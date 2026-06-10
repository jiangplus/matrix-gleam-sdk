//// Megolm: the group ratchet behind `m.megolm.v1.aes-sha2`. One sender
//// encrypts every room message with their own outbound session; the ratchet
//// state is shared with the room over Olm (as an `m.room_key`) so each
//// recipient builds a matching inbound session.
////
//// The ratchet is four 32-byte parts that can wind forward cheaply but not
//// back, giving forward secrecy from any shared point onward. Authenticity
//// comes from an Ed25519 signature on every message. Byte-compatible with
//// libolm / vodozemac.

import gleam/bit_array
import gleam/result
import matrix/crypto/olm.{type KeyPair, KeyPair}
import matrix/crypto/primitives as p
import matrix/crypto/wire

const keys_info = <<"MEGOLM_KEYS":utf8>>

/// The most ratchet steps a single decrypt will advance. The ratchet is
/// wound one step at a time, so without a bound an attacker-chosen index
/// (up to 2^32) would hang the process. A generous cap still covers any
/// realistic room before its session is rotated.
const max_advance = 1_000_000

const tag_message_index = 0x08

const tag_ciphertext = 0x12

/// The four-part Megolm ratchet; each part is 32 bytes.
pub type Ratchet {
  Ratchet(r0: BitArray, r1: BitArray, r2: BitArray, r3: BitArray)
}

// --- Outbound (the sender's own session) -------------------------------

pub type Outbound {
  Outbound(signing: KeyPair, ratchet: Ratchet, counter: Int)
}

/// Start a new outbound group session: a random 1024-bit ratchet and a fresh
/// Ed25519 signing keypair.
pub fn create_outbound() -> Outbound {
  let ratchet =
    Ratchet(
      r0: p.random_bytes(32),
      r1: p.random_bytes(32),
      r2: p.random_bytes(32),
      r3: p.random_bytes(32),
    )
  Outbound(signing: olm_keypair(), ratchet:, counter: 0)
}

fn olm_keypair() -> KeyPair {
  let #(private, public) = p.ed25519_generate()
  KeyPair(private, public)
}

/// Session identifier: unpadded base64 of the Ed25519 public key.
pub fn outbound_id(session: Outbound) -> String {
  p.encode_base64(session.signing.public)
}

/// The shareable session key (sharing format, signed) for the *current*
/// ratchet position. Put this in an `m.room_key` so recipients can decrypt
/// messages from here onward. Unpadded base64.
pub fn outbound_session_key(session: Outbound) -> String {
  let body = <<
    0x02,
    session.counter:size(32),
    session.ratchet.r0:bits,
    session.ratchet.r1:bits,
    session.ratchet.r2:bits,
    session.ratchet.r3:bits,
    session.signing.public:bits,
  >>
  let signature =
    p.ed25519_sign(session.signing.private, session.signing.public, body)
  p.encode_base64(<<body:bits, signature:bits>>)
}

/// Current message index of the outbound session.
pub fn outbound_message_index(session: Outbound) -> Int {
  session.counter
}

/// Encrypt a plaintext and advance the ratchet. Returns the next session and
/// the base64 message body for an `m.room.encrypted` `ciphertext`.
pub fn encrypt(session: Outbound, plaintext: BitArray) -> #(Outbound, String) {
  let #(aes_key, hmac_key, iv) = message_keys(session.ratchet)
  let ciphertext = p.aes_cbc_encrypt(aes_key, iv, plaintext)

  let payload = <<
    wire.int_field(tag_message_index, session.counter):bits,
    wire.bytes_field(tag_ciphertext, ciphertext):bits,
  >>
  let pre_mac = <<0x03, payload:bits>>
  let mac = truncate_mac(p.hmac_sha256(hmac_key, pre_mac))
  let unsigned = <<pre_mac:bits, mac:bits>>
  let signature =
    p.ed25519_sign(session.signing.private, session.signing.public, unsigned)
  let message = <<unsigned:bits, signature:bits>>

  let #(ratchet, counter) = advance(session.ratchet, session.counter)
  #(Outbound(..session, ratchet:, counter:), p.encode_base64(message))
}

// --- Inbound (a recipient's view of someone's session) -----------------

/// A recipient's view of a sender's session. We keep two ratchet positions,
/// as libolm does: `initial` (the earliest known, never wound forward — for
/// re-reading history and exporting) and `current` (a cache advanced as we
/// decrypt, so in-order reading is O(1) per message instead of re-winding
/// from the start every time).
pub type Inbound {
  Inbound(
    signing_public: BitArray,
    initial: Ratchet,
    initial_counter: Int,
    current: Ratchet,
    current_counter: Int,
  )
}

fn new_inbound(public: BitArray, ratchet: Ratchet, counter: Int) -> Inbound {
  Inbound(
    signing_public: public,
    initial: ratchet,
    initial_counter: counter,
    current: ratchet,
    current_counter: counter,
  )
}

/// Build an inbound session from a received `session_key` (sharing format).
/// The signature is verified against the embedded Ed25519 key.
pub fn import_inbound(session_key: String) -> Result(Inbound, Nil) {
  use raw <- result.try(p.decode_base64(session_key))
  case raw {
    <<
      0x02,
      counter:size(32),
      r0:bytes-32,
      r1:bytes-32,
      r2:bytes-32,
      r3:bytes-32,
      public:bytes-32,
      signature:bytes-64,
    >> -> {
      let body = <<
        0x02,
        counter:size(32),
        r0:bits,
        r1:bits,
        r2:bits,
        r3:bits,
        public:bits,
      >>
      case p.ed25519_verify(public, body, signature) {
        True -> Ok(new_inbound(public, Ratchet(r0, r1, r2, r3), counter))
        False -> Error(Nil)
      }
    }
    _ -> Error(Nil)
  }
}

/// Session identifier: unpadded base64 of the signing public key.
pub fn inbound_id(session: Inbound) -> String {
  p.encode_base64(session.signing_public)
}

/// The first message index this inbound session can decrypt.
pub fn inbound_first_index(session: Inbound) -> Int {
  session.initial_counter
}

/// Export the session at its *earliest* ratchet position (export format, no
/// signature) for persistence or forwarding — keeping the earliest position
/// preserves the ability to decrypt history. Unpadded base64.
pub fn export_inbound(session: Inbound) -> String {
  p.encode_base64(<<
    0x01,
    session.initial_counter:size(32),
    session.initial.r0:bits,
    session.initial.r1:bits,
    session.initial.r2:bits,
    session.initial.r3:bits,
    session.signing_public:bits,
  >>)
}

/// Re-import a session previously produced by `export_inbound`.
pub fn import_exported(exported: String) -> Result(Inbound, Nil) {
  use raw <- result.try(p.decode_base64(exported))
  case raw {
    <<
      0x01,
      counter:size(32),
      r0:bytes-32,
      r1:bytes-32,
      r2:bytes-32,
      r3:bytes-32,
      public:bytes-32,
    >> -> Ok(new_inbound(public, Ratchet(r0, r1, r2, r3), counter))
    _ -> Error(Nil)
  }
}

/// Decrypt a Megolm message. Returns the (possibly cache-advanced) session,
/// the ratchet index, and the plaintext. History can be decrypted repeatedly;
/// the caller rejects indices it has already seen (replay protection). Fails
/// if the message predates the session's earliest ratchet, if the Ed25519
/// signature is invalid, or if the MAC/padding is wrong.
///
/// Reading a room in order is O(1) per message: when the index is at or ahead
/// of the cached position the ratchet advances from the cache; only an
/// out-of-order (earlier) message re-winds from the earliest ratchet.
pub fn decrypt(
  session: Inbound,
  body: String,
) -> Result(#(Inbound, Int, BitArray), Nil) {
  use message <- result.try(p.decode_base64(body))
  let total = bit_array.byte_size(message)
  use <- bool_guard(total >= 73)

  use unsigned <- result.try(bit_array.slice(message, 0, total - 64))
  use signature <- result.try(bit_array.slice(message, total - 64, 64))
  use <- bool_guard(p.ed25519_verify(session.signing_public, unsigned, signature))

  let mac_len = bit_array.byte_size(unsigned) - 8
  use pre_mac <- result.try(bit_array.slice(unsigned, 0, mac_len))
  use mac <- result.try(bit_array.slice(unsigned, mac_len, 8))
  use <- bool_guard(bit_array.slice(pre_mac, 0, 1) == Ok(<<0x03>>))
  use payload <- result.try(bit_array.slice(pre_mac, 1, mac_len - 1))

  use #(index, ciphertext) <- result.try(parse_payload(payload))
  use <- bool_guard(index >= session.initial_counter)

  // Advance from the cache when the message is at or ahead of it; otherwise
  // re-wind from the earliest ratchet (out-of-order delivery).
  let from_cache = index >= session.current_counter
  let #(base, base_counter) = case from_cache {
    True -> #(session.current, session.current_counter)
    False -> #(session.initial, session.initial_counter)
  }
  use <- bool_guard(index - base_counter <= max_advance)

  let ratchet = advance_to(base, base_counter, index)
  let #(aes_key, hmac_key, iv) = message_keys(ratchet)
  use <- bool_guard(truncate_mac(p.hmac_sha256(hmac_key, pre_mac)) == mac)
  use plaintext <- result.try(p.aes_cbc_decrypt(aes_key, iv, ciphertext))

  // Move the cache forward (only ever forward).
  let session = case from_cache {
    True -> Inbound(..session, current: ratchet, current_counter: index)
    False -> session
  }
  Ok(#(session, index, plaintext))
}

// --- Persistence -------------------------------------------------------

/// Serialise an outbound session (including its private signing key) for
/// storage. Unpadded base64 of `counter ∥ ratchet ∥ private ∥ public`.
pub fn pickle_outbound(session: Outbound) -> String {
  p.encode_base64(<<
    session.counter:size(32),
    session.ratchet.r0:bits,
    session.ratchet.r1:bits,
    session.ratchet.r2:bits,
    session.ratchet.r3:bits,
    session.signing.private:bits,
    session.signing.public:bits,
  >>)
}

pub fn unpickle_outbound(pickled: String) -> Result(Outbound, Nil) {
  use raw <- result.try(p.decode_base64(pickled))
  case raw {
    <<
      counter:size(32),
      r0:bytes-32,
      r1:bytes-32,
      r2:bytes-32,
      r3:bytes-32,
      private:bytes-32,
      public:bytes-32,
    >> ->
      Ok(Outbound(
        signing: KeyPair(private, public),
        ratchet: Ratchet(r0, r1, r2, r3),
        counter:,
      ))
    _ -> Error(Nil)
  }
}

// --- Ratchet algorithm -------------------------------------------------

/// Advance the ratchet by one step, per the Megolm reseeding rules: every
/// 2^8 steps part 3 reseeds from part 2, every 2^16 from part 1, every 2^24
/// from part 0; otherwise part 3 just rehashes itself.
fn advance(ratchet: Ratchet, counter: Int) -> #(Ratchet, Int) {
  let next = counter + 1
  let h = reseed_level(next)
  let source = part(ratchet, h)
  let advanced =
    Ratchet(
      r0: reseeded(ratchet.r0, source, 0, h),
      r1: reseeded(ratchet.r1, source, 1, h),
      r2: reseeded(ratchet.r2, source, 2, h),
      r3: reseeded(ratchet.r3, source, 3, h),
    )
  #(advanced, next)
}

fn advance_to(ratchet: Ratchet, from: Int, to: Int) -> Ratchet {
  case from >= to {
    True -> ratchet
    False -> {
      let #(next, counter) = advance(ratchet, from)
      advance_to(next, counter, to)
    }
  }
}

/// Which part the next index reseeds from: 0 every 2^24, 1 every 2^16,
/// 2 every 2^8, otherwise 3.
fn reseed_level(index: Int) -> Int {
  case index {
    _ if index % 0x1000000 == 0 -> 0
    _ if index % 0x10000 == 0 -> 1
    _ if index % 0x100 == 0 -> 2
    _ -> 3
  }
}

/// Part `i` of the advanced ratchet: rehashed from `source` when `i >= h`,
/// otherwise carried over unchanged. H_i(A) = HMAC(A, <<i>>).
fn reseeded(current: BitArray, source: BitArray, i: Int, h: Int) -> BitArray {
  case i >= h {
    True -> p.hmac_sha256(source, <<i>>)
    False -> current
  }
}

fn part(ratchet: Ratchet, index: Int) -> BitArray {
  case index {
    0 -> ratchet.r0
    1 -> ratchet.r1
    2 -> ratchet.r2
    _ -> ratchet.r3
  }
}

fn message_keys(ratchet: Ratchet) -> #(BitArray, BitArray, BitArray) {
  let material = <<
    ratchet.r0:bits,
    ratchet.r1:bits,
    ratchet.r2:bits,
    ratchet.r3:bits,
  >>
  let okm = p.hkdf_sha256(p.zero_salt, material, keys_info, 80)
  let assert <<aes_key:bytes-32, hmac_key:bytes-32, iv:bytes-16>> = okm
  #(aes_key, hmac_key, iv)
}

fn truncate_mac(mac: BitArray) -> BitArray {
  let assert Ok(eight) = bit_array.slice(mac, 0, 8)
  eight
}

fn parse_payload(payload: BitArray) -> Result(#(Int, BitArray), Nil) {
  use #(tag1, rest1) <- result.try(wire.take_varint(payload))
  use <- bool_guard(tag1 == tag_message_index)
  use #(index, rest2) <- result.try(wire.take_varint(rest1))
  use #(tag2, rest3) <- result.try(wire.take_varint(rest2))
  use <- bool_guard(tag2 == tag_ciphertext)
  use #(ciphertext, _) <- result.try(wire.take_bytes(rest3))
  Ok(#(index, ciphertext))
}

fn bool_guard(condition: Bool, continue: fn() -> Result(a, Nil)) -> Result(a, Nil) {
  case condition {
    True -> continue()
    False -> Error(Nil)
  }
}
