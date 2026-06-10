//// Olm: the double ratchet used for 1-to-1 (device-to-device) channels in
//// Matrix. It is the secure pipe over which Megolm room keys are shared.
////
//// This is a faithful, byte-compatible implementation of
//// `m.olm.v1.curve25519-aes-sha2` as defined by the Olm spec, so messages
//// produced here interoperate with libolm / vodozemac.
////
//// The whole module is pure: an `Account` and `Session` are immutable
//// values, and every operation returns the next state alongside its output.

import gleam/bit_array
import gleam/dynamic/decode.{type Decoder}
import gleam/int
import gleam/json.{type Json}
import gleam/list
import gleam/option.{type Option, None, Some}
import gleam/result
import matrix/crypto/primitives as p
import matrix/crypto/wire

// HKDF info strings and ratchet constants, fixed by the Olm spec.
const root_info = <<"OLM_ROOT":utf8>>

const ratchet_info = <<"OLM_RATCHET":utf8>>

const cipher_info = <<"OLM_KEYS":utf8>>

/// The most chain-key steps we will skip to decrypt an out-of-order message,
/// matching libolm. Bounds the work (and memory) an attacker can force.
const max_skip = 2000

// Field tags for the Olm message wire format.
const tag_ratchet_key = 0x0A

const tag_chain_index = 0x10

const tag_ciphertext = 0x22

const tag_one_time_key = 0x0A

const tag_base_key = 0x12

const tag_identity_key = 0x1A

const tag_message = 0x22

pub type KeyPair {
  KeyPair(private: BitArray, public: BitArray)
}

// --- Account -----------------------------------------------------------

/// A device's long-lived Olm identity plus its pool of one-time keys.
pub type Account {
  Account(
    /// Ed25519 signing key — the device fingerprint.
    signing: KeyPair,
    /// Curve25519 identity key — used for Olm key agreement.
    identity: KeyPair,
    one_time_keys: List(OneTimeKey),
    next_id: Int,
  )
}

pub type OneTimeKey {
  OneTimeKey(id: String, key: KeyPair, published: Bool)
}

/// Create a device account with fresh identity keys and no one-time keys.
pub fn create_account() -> Account {
  let #(sign_priv, sign_pub) = p.ed25519_generate()
  let #(id_priv, id_pub) = p.x25519_generate()
  Account(
    signing: KeyPair(sign_priv, sign_pub),
    identity: KeyPair(id_priv, id_pub),
    one_time_keys: [],
    next_id: 0,
  )
}

/// The device's public identity keys as unpadded base64:
/// `#(ed25519, curve25519)`.
pub fn identity_keys(account: Account) -> #(String, String) {
  #(
    p.encode_base64(account.signing.public),
    p.encode_base64(account.identity.public),
  )
}

/// Generate `count` new one-time keys, added unpublished to the pool.
pub fn generate_one_time_keys(account: Account, count: Int) -> Account {
  case count {
    n if n <= 0 -> account
    _ -> {
      let #(priv, pub_key) = p.x25519_generate()
      let key =
        OneTimeKey(
          id: "otk" <> int.to_string(account.next_id),
          key: KeyPair(priv, pub_key),
          published: False,
        )
      generate_one_time_keys(
        Account(
          ..account,
          one_time_keys: [key, ..account.one_time_keys],
          next_id: account.next_id + 1,
        ),
        count - 1,
      )
    }
  }
}

/// Unpublished one-time keys as `#(id, curve25519_base64)`, ready to be
/// signed and uploaded.
pub fn unpublished_one_time_keys(account: Account) -> List(#(String, String)) {
  account.one_time_keys
  |> list.filter(fn(otk) { !otk.published })
  |> list.map(fn(otk) { #(otk.id, p.encode_base64(otk.key.public)) })
}

/// Mark every one-time key as published (call after a successful upload).
pub fn mark_published(account: Account) -> Account {
  Account(
    ..account,
    one_time_keys: list.map(account.one_time_keys, fn(otk) {
      OneTimeKey(..otk, published: True)
    }),
  )
}

fn take_one_time_key(account: Account, public: BitArray) -> Result(KeyPair, Nil) {
  account.one_time_keys
  |> list.find(fn(otk) { otk.key.public == public })
  |> result.map(fn(otk) { otk.key })
}

fn drop_one_time_key(account: Account, public: BitArray) -> Account {
  Account(
    ..account,
    one_time_keys: list.filter(account.one_time_keys, fn(otk) {
      otk.key.public != public
    }),
  )
}

// --- Session -----------------------------------------------------------

/// An established (or half-established) Olm channel with one other device.
pub type Session {
  Session(
    root_key: BitArray,
    sending: Option(Chain),
    receiving: List(ReceiverChain),
    /// Set until the first reply is received; while present, every outgoing
    /// message is a pre-key message carrying the 3DH inputs.
    prekey: Option(PreKey),
    skipped: List(SkippedKey),
  )
}

pub type Chain {
  Chain(ratchet: KeyPair, chain_key: BitArray, index: Int)
}

pub type ReceiverChain {
  ReceiverChain(ratchet_key: BitArray, chain_key: BitArray, index: Int)
}

pub type PreKey {
  PreKey(identity: BitArray, base: BitArray, one_time: BitArray)
}

pub type SkippedKey {
  SkippedKey(ratchet_key: BitArray, index: Int, message_key: BitArray)
}

/// Olm distinguishes the first message(s) of a session (type 0, pre-key)
/// from the rest (type 1, normal). The transport must convey which is which.
pub type MessageType {
  PreKeyMessage
  NormalMessage
}

/// Identifier libolm uses for an Olm session: base64 of SHA-256 over the
/// concatenated 3DH public keys. Stable across both peers.
pub fn session_id(session: Session) -> String {
  case session.prekey {
    Some(pre) ->
      p.encode_base64(p.sha256(<<
        pre.identity:bits,
        pre.base:bits,
        pre.one_time:bits,
      >>))
    None ->
      // Once established, fall back to the root key (rarely needed for IDs).
      p.encode_base64(p.sha256(session.root_key))
  }
}

// --- Outbound session creation -----------------------------------------

/// Alice creates a session to Bob from his published keys. `their_identity`
/// and `their_one_time` are Bob's Curve25519 keys, unpadded base64.
pub fn create_outbound(
  account: Account,
  their_identity their_identity: String,
  their_one_time their_one_time: String,
) -> Result(Session, Nil) {
  use bob_identity <- result.try(p.decode_base64(their_identity))
  use bob_one_time <- result.try(p.decode_base64(their_one_time))

  // Ephemeral base key E_A and first ratchet key T_0.
  let #(base_priv, base_pub) = p.x25519_generate()
  let #(ratchet_priv, ratchet_pub) = p.x25519_generate()

  // Triple Diffie-Hellman: S = I_A·E_B ∥ E_A·I_B ∥ E_A·E_B.
  let secret = <<
    p.x25519_ecdh(account.identity.private, bob_one_time):bits,
    p.x25519_ecdh(base_priv, bob_identity):bits,
    p.x25519_ecdh(base_priv, bob_one_time):bits,
  >>

  let derived = p.hkdf_sha256(p.zero_salt, secret, root_info, 64)
  let assert <<root_key:bytes-32, chain_key:bytes-32>> = derived

  Ok(Session(
    root_key:,
    sending: Some(Chain(
      ratchet: KeyPair(ratchet_priv, ratchet_pub),
      chain_key:,
      index: 0,
    )),
    receiving: [],
    prekey: Some(PreKey(
      identity: account.identity.public,
      base: base_pub,
      one_time: bob_one_time,
    )),
    skipped: [],
  ))
}

// --- Inbound session creation ------------------------------------------

pub type Inbound {
  Inbound(account: Account, session: Session, plaintext: BitArray)
}

/// Bob creates a session from Alice's pre-key message and decrypts it. The
/// returned account has the consumed one-time key removed. `their_identity`
/// is Alice's Curve25519 identity key (unpadded base64); `body` is the
/// base64 pre-key message body.
pub fn create_inbound(
  account: Account,
  their_identity their_identity: String,
  body body: String,
) -> Result(Inbound, Nil) {
  use alice_identity <- result.try(p.decode_base64(their_identity))
  use message <- result.try(p.decode_base64(body))
  use #(one_time_pub, base_pub, identity_pub, inner) <- result.try(
    parse_prekey(message),
  )

  // The pre-key must name our identity key, and a one-time key we still hold.
  use <- guard(identity_pub == alice_identity)
  use bob_one_time <- result.try(take_one_time_key(account, one_time_pub))

  // Triple DH from Bob's side; yields the same secret Alice derived.
  let secret = <<
    p.x25519_ecdh(bob_one_time.private, alice_identity):bits,
    p.x25519_ecdh(account.identity.private, base_pub):bits,
    p.x25519_ecdh(bob_one_time.private, base_pub):bits,
  >>
  let derived = p.hkdf_sha256(p.zero_salt, secret, root_info, 64)
  let assert <<root_key:bytes-32, chain_key:bytes-32>> = derived

  // The embedded normal message carries Alice's ratchet key T_0.
  use #(ratchet_key, index, ciphertext, pre_mac, mac) <- result.try(
    parse_message(inner),
  )

  let receiver = ReceiverChain(ratchet_key:, chain_key:, index: 0)
  let session =
    Session(root_key:, sending: None, receiving: [receiver], prekey: None, skipped: [])

  use #(session, plaintext) <- result.try(decrypt_with_chain(
    session,
    receiver,
    index,
    ciphertext,
    pre_mac,
    mac,
  ))

  Ok(Inbound(
    account: drop_one_time_key(account, one_time_pub),
    session:,
    plaintext:,
  ))
}

/// Does this pre-key message belong to an existing session? Lets a client
/// avoid creating a duplicate session for a retransmitted pre-key message.
pub fn matches_inbound(session: Session, body: String) -> Bool {
  case session.prekey, p.decode_base64(body) {
    Some(pre), Ok(message) ->
      case parse_prekey(message) {
        Ok(#(_one_time, base_pub, identity_pub, _inner)) ->
          base_pub == pre.base && identity_pub == pre.identity
        Error(_) -> False
      }
    _, _ -> False
  }
}

// --- Encryption --------------------------------------------------------

/// Encrypt a plaintext, advancing the session. Returns the next session, the
/// message type, and the base64 message body.
pub fn encrypt(
  session: Session,
  plaintext: BitArray,
) -> #(Session, MessageType, String) {
  // Ensure we have a sending chain (creating one performs a DH ratchet step).
  let #(session, chain) = ensure_sending(session)

  let message_key = chain_message_key(chain.chain_key)
  let next_chain =
    Chain(..chain, chain_key: advance_chain(chain.chain_key), index: chain.index + 1)

  let #(aes_key, hmac_key, iv) = cipher_keys(message_key)
  let ciphertext = p.aes_cbc_encrypt(aes_key, iv, plaintext)

  let payload = <<
    wire.bytes_field(tag_ratchet_key, chain.ratchet.public):bits,
    wire.int_field(tag_chain_index, chain.index):bits,
    wire.bytes_field(tag_ciphertext, ciphertext):bits,
  >>
  let pre_mac = <<0x03, payload:bits>>
  let mac = truncate_mac(p.hmac_sha256(hmac_key, pre_mac))
  let inner = <<pre_mac:bits, mac:bits>>

  let session = Session(..session, sending: Some(next_chain))

  case session.prekey {
    Some(pre) -> {
      let wrapper = <<
        0x03,
        wire.bytes_field(tag_one_time_key, pre.one_time):bits,
        wire.bytes_field(tag_base_key, pre.base):bits,
        wire.bytes_field(tag_identity_key, pre.identity):bits,
        wire.bytes_field(tag_message, inner):bits,
      >>
      #(session, PreKeyMessage, p.encode_base64(wrapper))
    }
    None -> #(session, NormalMessage, p.encode_base64(inner))
  }
}

// --- Decryption --------------------------------------------------------

/// Decrypt an incoming message, advancing the session. A successful decrypt
/// of a `PreKeyMessage` also clears the session's pre-key state.
pub fn decrypt(
  session: Session,
  message_type: MessageType,
  body: String,
) -> Result(#(Session, BitArray), Nil) {
  use raw <- result.try(p.decode_base64(body))
  use inner <- result.try(case message_type {
    NormalMessage -> Ok(raw)
    PreKeyMessage ->
      parse_prekey(raw) |> result.map(fn(parts) { parts.3 })
  })

  use #(ratchet_key, index, ciphertext, pre_mac, mac) <- result.try(
    parse_message(inner),
  )

  // Receiving any message ends the pre-key phase: from now on we have a
  // reply to ratchet against and send compact normal messages.
  let session = Session(..session, prekey: None)

  case find_receiver(session, ratchet_key) {
    Some(chain) ->
      decrypt_with_chain(session, chain, index, ciphertext, pre_mac, mac)
    None -> {
      // Unknown ratchet key: DH-ratchet a new receiver chain into being.
      use #(session, chain) <- result.try(ratchet_in(session, ratchet_key))
      decrypt_with_chain(session, chain, index, ciphertext, pre_mac, mac)
    }
  }
}

// --- Ratchet mechanics -------------------------------------------------

fn ensure_sending(session: Session) -> #(Session, Chain) {
  case session.sending {
    Some(chain) -> #(session, chain)
    None -> {
      // DH ratchet step: new ratchet key, advance the root key.
      let #(ratchet_priv, ratchet_pub) = p.x25519_generate()
      let assert Some(latest) = list.first(session.receiving) |> option.from_result
      let dh = p.x25519_ecdh(ratchet_priv, latest.ratchet_key)
      let derived = p.hkdf_sha256(session.root_key, dh, ratchet_info, 64)
      let assert <<root_key:bytes-32, chain_key:bytes-32>> = derived
      let chain =
        Chain(ratchet: KeyPair(ratchet_priv, ratchet_pub), chain_key:, index: 0)
      #(Session(..session, root_key:, sending: Some(chain)), chain)
    }
  }
}

fn ratchet_in(
  session: Session,
  their_ratchet: BitArray,
) -> Result(#(Session, ReceiverChain), Nil) {
  // The "previous" ratchet key is our current sending ratchet's private key.
  use sending <- result.try(option.to_result(session.sending, Nil))
  let dh = p.x25519_ecdh(sending.ratchet.private, their_ratchet)
  let derived = p.hkdf_sha256(session.root_key, dh, ratchet_info, 64)
  let assert <<root_key:bytes-32, chain_key:bytes-32>> = derived
  let chain = ReceiverChain(ratchet_key: their_ratchet, chain_key:, index: 0)
  // Adopt the new receiver chain and drop our sending chain so the next send
  // performs its own ratchet step.
  let session =
    Session(
      ..session,
      root_key:,
      sending: None,
      receiving: [chain, ..session.receiving],
    )
  Ok(#(session, chain))
}

fn find_receiver(
  session: Session,
  ratchet_key: BitArray,
) -> Option(ReceiverChain) {
  session.receiving
  |> list.find(fn(chain) { chain.ratchet_key == ratchet_key })
  |> option.from_result
}

/// Decrypt against a known receiver chain, advancing it (and banking skipped
/// message keys) as needed.
fn decrypt_with_chain(
  session: Session,
  chain: ReceiverChain,
  target_index: Int,
  ciphertext: BitArray,
  pre_mac: BitArray,
  mac: BitArray,
) -> Result(#(Session, BitArray), Nil) {
  case target_index < chain.index {
    // Out-of-order: only decryptable from a banked skipped key.
    True -> {
      use skipped <- result.try(find_skipped(session, chain.ratchet_key, target_index))
      use plaintext <- result.try(open(skipped, ciphertext, pre_mac, mac))
      let session =
        Session(
          ..session,
          skipped: remove_skipped(session.skipped, chain.ratchet_key, target_index),
        )
      Ok(#(session, plaintext))
    }
    False -> {
      // Refuse to skip an implausible number of messages: each skipped index
      // banks a message key, so an attacker-chosen huge index would exhaust
      // memory before the MAC is ever checked.
      use <- guard(target_index - chain.index <= max_skip)
      // Advance to target_index, banking each intermediate message key.
      let #(chain_key, skipped) =
        advance_to(chain.chain_key, chain.index, target_index, chain.ratchet_key, [])
      let message_key = chain_message_key(chain_key)
      use plaintext <- result.try(open(message_key, ciphertext, pre_mac, mac))
      let advanced =
        ReceiverChain(
          ..chain,
          chain_key: advance_chain(chain_key),
          index: target_index + 1,
        )
      let session =
        Session(
          ..session,
          receiving: replace_receiver(session.receiving, advanced),
          skipped: list.append(skipped, session.skipped),
        )
      Ok(#(session, plaintext))
    }
  }
}

fn advance_to(
  chain_key: BitArray,
  from from: Int,
  to to: Int,
  ratchet_key ratchet_key: BitArray,
  banked banked: List(SkippedKey),
) -> #(BitArray, List(SkippedKey)) {
  case from >= to {
    True -> #(chain_key, banked)
    False ->
      advance_to(
        advance_chain(chain_key),
        from + 1,
        to,
        ratchet_key,
        [
          SkippedKey(ratchet_key:, index: from, message_key: chain_message_key(chain_key)),
          ..banked
        ],
      )
  }
}

fn open(
  message_key: BitArray,
  ciphertext: BitArray,
  pre_mac: BitArray,
  mac: BitArray,
) -> Result(BitArray, Nil) {
  let #(aes_key, hmac_key, iv) = cipher_keys(message_key)
  use <- guard(truncate_mac(p.hmac_sha256(hmac_key, pre_mac)) == mac)
  p.aes_cbc_decrypt(aes_key, iv, ciphertext)
}

// --- Key schedule helpers ----------------------------------------------

fn advance_chain(chain_key: BitArray) -> BitArray {
  p.hmac_sha256(chain_key, <<0x02>>)
}

fn chain_message_key(chain_key: BitArray) -> BitArray {
  p.hmac_sha256(chain_key, <<0x01>>)
}

fn cipher_keys(message_key: BitArray) -> #(BitArray, BitArray, BitArray) {
  let okm = p.hkdf_sha256(p.zero_salt, message_key, cipher_info, 80)
  let assert <<aes_key:bytes-32, hmac_key:bytes-32, iv:bytes-16>> = okm
  #(aes_key, hmac_key, iv)
}

fn truncate_mac(mac: BitArray) -> BitArray {
  let assert Ok(eight) = bit_array.slice(mac, 0, 8)
  eight
}

// --- Skipped-key bookkeeping -------------------------------------------

fn find_skipped(
  session: Session,
  ratchet_key: BitArray,
  index: Int,
) -> Result(BitArray, Nil) {
  session.skipped
  |> list.find(fn(s) { s.ratchet_key == ratchet_key && s.index == index })
  |> result.map(fn(s) { s.message_key })
}

fn remove_skipped(
  skipped: List(SkippedKey),
  ratchet_key: BitArray,
  index: Int,
) -> List(SkippedKey) {
  list.filter(skipped, fn(s) { !{ s.ratchet_key == ratchet_key && s.index == index } })
}

fn replace_receiver(
  chains: List(ReceiverChain),
  updated: ReceiverChain,
) -> List(ReceiverChain) {
  list.map(chains, fn(chain) {
    case chain.ratchet_key == updated.ratchet_key {
      True -> updated
      False -> chain
    }
  })
}

// --- Wire parsing ------------------------------------------------------

/// Parse a normal Olm message into its fields, plus the regions the MAC
/// covers. Returns `#(ratchet_key, index, ciphertext, pre_mac, mac)`.
fn parse_message(
  message: BitArray,
) -> Result(#(BitArray, Int, BitArray, BitArray, BitArray), Nil) {
  let total = bit_array.byte_size(message)
  use <- guard(total >= 9)
  use pre_mac <- result.try(bit_array.slice(message, 0, total - 8))
  use mac <- result.try(bit_array.slice(message, total - 8, 8))
  use <- guard(bit_array.slice(message, 0, 1) == Ok(<<0x03>>))
  use payload <- result.try(bit_array.slice(pre_mac, 1, total - 9))

  let fields = parse_fields(payload, [])
  use ratchet_key <- result.try(field_bytes(fields, tag_ratchet_key))
  use index <- result.try(field_int(fields, tag_chain_index))
  use ciphertext <- result.try(field_bytes(fields, tag_ciphertext))
  Ok(#(ratchet_key, index, ciphertext, pre_mac, mac))
}

/// Parse a pre-key message into
/// `#(one_time_key, base_key, identity_key, embedded_message)`.
fn parse_prekey(
  message: BitArray,
) -> Result(#(BitArray, BitArray, BitArray, BitArray), Nil) {
  let total = bit_array.byte_size(message)
  use <- guard(total >= 1)
  use <- guard(bit_array.slice(message, 0, 1) == Ok(<<0x03>>))
  use payload <- result.try(bit_array.slice(message, 1, total - 1))
  let fields = parse_fields(payload, [])
  use one_time <- result.try(field_bytes(fields, tag_one_time_key))
  use base <- result.try(field_bytes(fields, tag_base_key))
  use identity <- result.try(field_bytes(fields, tag_identity_key))
  use inner <- result.try(field_bytes(fields, tag_message))
  Ok(#(one_time, base, identity, inner))
}

type Field {
  IntValue(tag: Int, value: Int)
  BytesValue(tag: Int, value: BitArray)
}

fn parse_fields(input: BitArray, acc: List(Field)) -> List(Field) {
  case wire.take_varint(input) {
    Error(_) -> list.reverse(acc)
    Ok(#(tag, rest)) ->
      case int.bitwise_and(tag, 0x07) {
        0 ->
          case wire.take_varint(rest) {
            Ok(#(value, more)) ->
              parse_fields(more, [IntValue(tag, value), ..acc])
            Error(_) -> list.reverse(acc)
          }
        2 ->
          case wire.take_bytes(rest) {
            Ok(#(value, more)) ->
              parse_fields(more, [BytesValue(tag, value), ..acc])
            Error(_) -> list.reverse(acc)
          }
        _ -> list.reverse(acc)
      }
  }
}

fn field_bytes(fields: List(Field), tag: Int) -> Result(BitArray, Nil) {
  list.find_map(fields, fn(field) {
    case field {
      BytesValue(t, value) if t == tag -> Ok(value)
      _ -> Error(Nil)
    }
  })
}

fn field_int(fields: List(Field), tag: Int) -> Result(Int, Nil) {
  list.find_map(fields, fn(field) {
    case field {
      IntValue(t, value) if t == tag -> Ok(value)
      _ -> Error(Nil)
    }
  })
}

fn guard(condition: Bool, continue: fn() -> Result(a, Nil)) -> Result(a, Nil) {
  case condition {
    True -> continue()
    False -> Error(Nil)
  }
}

// --- Persistence -------------------------------------------------------
// Accounts and sessions serialise to JSON with all binary fields as
// unpadded base64. These power the engine's encrypted-at-rest store.

fn bits(data: BitArray) -> Json {
  json.string(p.encode_base64(data))
}

fn bits_decoder() -> Decoder(BitArray) {
  use text <- decode.then(decode.string)
  case p.decode_base64(text) {
    Ok(data) -> decode.success(data)
    Error(_) -> decode.failure(<<>>, "base64")
  }
}

pub fn account_to_json(account: Account) -> Json {
  json.object([
    #("sign_priv", bits(account.signing.private)),
    #("sign_pub", bits(account.signing.public)),
    #("id_priv", bits(account.identity.private)),
    #("id_pub", bits(account.identity.public)),
    #("next_id", json.int(account.next_id)),
    #(
      "otks",
      json.array(account.one_time_keys, fn(otk) {
        json.object([
          #("id", json.string(otk.id)),
          #("priv", bits(otk.key.private)),
          #("pub", bits(otk.key.public)),
          #("published", json.bool(otk.published)),
        ])
      }),
    ),
  ])
}

pub fn account_decoder() -> Decoder(Account) {
  use sign_priv <- decode.field("sign_priv", bits_decoder())
  use sign_pub <- decode.field("sign_pub", bits_decoder())
  use id_priv <- decode.field("id_priv", bits_decoder())
  use id_pub <- decode.field("id_pub", bits_decoder())
  use next_id <- decode.field("next_id", decode.int)
  use one_time_keys <- decode.field("otks", decode.list(otk_decoder()))
  decode.success(Account(
    signing: KeyPair(sign_priv, sign_pub),
    identity: KeyPair(id_priv, id_pub),
    one_time_keys:,
    next_id:,
  ))
}

fn otk_decoder() -> Decoder(OneTimeKey) {
  use id <- decode.field("id", decode.string)
  use private <- decode.field("priv", bits_decoder())
  use public <- decode.field("pub", bits_decoder())
  use published <- decode.field("published", decode.bool)
  decode.success(OneTimeKey(id:, key: KeyPair(private, public), published:))
}

pub fn session_to_json(session: Session) -> Json {
  json.object([
    #("root", bits(session.root_key)),
    #("sending", case session.sending {
      Some(chain) ->
        json.object([
          #("rk_priv", bits(chain.ratchet.private)),
          #("rk_pub", bits(chain.ratchet.public)),
          #("ck", bits(chain.chain_key)),
          #("i", json.int(chain.index)),
        ])
      None -> json.null()
    }),
    #(
      "receiving",
      json.array(session.receiving, fn(chain) {
        json.object([
          #("rk", bits(chain.ratchet_key)),
          #("ck", bits(chain.chain_key)),
          #("i", json.int(chain.index)),
        ])
      }),
    ),
    #("prekey", case session.prekey {
      Some(pre) ->
        json.object([
          #("identity", bits(pre.identity)),
          #("base", bits(pre.base)),
          #("otk", bits(pre.one_time)),
        ])
      None -> json.null()
    }),
    #(
      "skipped",
      json.array(session.skipped, fn(s) {
        json.object([
          #("rk", bits(s.ratchet_key)),
          #("i", json.int(s.index)),
          #("mk", bits(s.message_key)),
        ])
      }),
    ),
  ])
}

pub fn session_decoder() -> Decoder(Session) {
  use root_key <- decode.field("root", bits_decoder())
  use sending <- decode.field("sending", decode.optional(sending_decoder()))
  use receiving <- decode.field("receiving", decode.list(receiver_decoder()))
  use prekey <- decode.field("prekey", decode.optional(prekey_decoder()))
  use skipped <- decode.field("skipped", decode.list(skipped_decoder()))
  decode.success(Session(root_key:, sending:, receiving:, prekey:, skipped:))
}

fn sending_decoder() -> Decoder(Chain) {
  use rk_priv <- decode.field("rk_priv", bits_decoder())
  use rk_pub <- decode.field("rk_pub", bits_decoder())
  use chain_key <- decode.field("ck", bits_decoder())
  use index <- decode.field("i", decode.int)
  decode.success(Chain(ratchet: KeyPair(rk_priv, rk_pub), chain_key:, index:))
}

fn receiver_decoder() -> Decoder(ReceiverChain) {
  use ratchet_key <- decode.field("rk", bits_decoder())
  use chain_key <- decode.field("ck", bits_decoder())
  use index <- decode.field("i", decode.int)
  decode.success(ReceiverChain(ratchet_key:, chain_key:, index:))
}

fn prekey_decoder() -> Decoder(PreKey) {
  use identity <- decode.field("identity", bits_decoder())
  use base <- decode.field("base", bits_decoder())
  use one_time <- decode.field("otk", bits_decoder())
  decode.success(PreKey(identity:, base:, one_time:))
}

fn skipped_decoder() -> Decoder(SkippedKey) {
  use ratchet_key <- decode.field("rk", bits_decoder())
  use index <- decode.field("i", decode.int)
  use message_key <- decode.field("mk", bits_decoder())
  decode.success(SkippedKey(ratchet_key:, index:, message_key:))
}
