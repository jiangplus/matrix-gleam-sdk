//// The E2EE engine: a `Vault` holding a device's Olm account and all its
//// Olm/Megolm sessions, plus the marshalling to and from the Matrix wire
//// JSON (`device_keys`, `m.room_key`, `m.room.encrypted`).
////
//// The Vault is the one stateful object in the SDK. Everything it produces
//// is plain JSON, and everything it consumes is plain JSON, so it stays
//// independent of the HTTP layer — `matrix/e2ee` wires it to the API.
////
//// Marshalling uses the canonical-JSON type from `matrix/crypto/primitives`
//// for anything that must be signed, so signature input bytes are exact.

import gleam/bit_array
import gleam/dict.{type Dict}
import gleam/dynamic.{type Dynamic}
import gleam/dynamic/decode.{type Decoder}
import gleam/json.{type Json}
import gleam/list
import gleam/result
import gleam/set.{type Set}
import matrix/crypto/megolm
import matrix/crypto/olm
import matrix/crypto/primitives.{
  type Json as CanonicalJson, JsonArray, JsonBool, JsonInt, JsonNull, JsonObject,
  JsonString,
} as p

pub const olm_algorithm = "m.olm.v1.curve25519-aes-sha2"

pub const megolm_algorithm = "m.megolm.v1.aes-sha2"

const device_algorithms = [olm_algorithm, megolm_algorithm]

/// A device's complete cryptographic state.
pub type Vault {
  Vault(
    user_id: String,
    device_id: String,
    account: olm.Account,
    /// Olm sessions keyed by the peer's Curve25519 identity key (base64).
    olm_sessions: Dict(String, olm.Session),
    /// Inbound Megolm sessions keyed by session ID — the keys to read rooms.
    inbound_group: Dict(String, megolm.Inbound),
    /// Our outbound Megolm sessions keyed by room ID.
    outbound_group: Dict(String, megolm.Outbound),
    /// Decrypted Megolm message indices per session, for replay rejection.
    seen: Dict(String, Set(Int)),
  )
}

/// Create a fresh device account.
pub fn new(user_id user_id: String, device_id device_id: String) -> Vault {
  Vault(
    user_id:,
    device_id:,
    account: olm.create_account(),
    olm_sessions: dict.new(),
    inbound_group: dict.new(),
    outbound_group: dict.new(),
    seen: dict.new(),
  )
}

/// The device's public identity keys: `#(ed25519, curve25519)`, base64.
pub fn identity_keys(vault: Vault) -> #(String, String) {
  olm.identity_keys(vault.account)
}

// --- Key upload payloads -----------------------------------------------

/// The signed `device_keys` object for `POST /keys/upload`.
pub fn device_keys(vault: Vault) -> Json {
  to_json(signed_device_keys(vault))
}

fn signed_device_keys(vault: Vault) -> CanonicalJson {
  let #(ed25519, curve25519) = identity_keys(vault)
  sign(
    vault,
    JsonObject([
      #("algorithms", JsonArray(list.map(device_algorithms, JsonString))),
      #("device_id", JsonString(vault.device_id)),
      #("user_id", JsonString(vault.user_id)),
      #(
        "keys",
        JsonObject([
          #("ed25519:" <> vault.device_id, JsonString(ed25519)),
          #("curve25519:" <> vault.device_id, JsonString(curve25519)),
        ]),
      ),
    ]),
  )
}

/// Generate `count` one-time keys and return the signed `one_time_keys`
/// object for `POST /keys/upload`, plus the vault holding the new keys.
/// Call `mark_keys_published` after the upload succeeds.
pub fn one_time_keys(vault: Vault, count: Int) -> #(Vault, Json) {
  let account = olm.generate_one_time_keys(vault.account, count)
  let vault = Vault(..vault, account:)
  let keys =
    olm.unpublished_one_time_keys(account)
    |> list.map(fn(entry) {
      let #(id, public) = entry
      let signed =
        sign(vault, JsonObject([#("key", JsonString(public))]))
      #("signed_curve25519:" <> id, to_json(signed))
    })
  #(vault, json.object(keys))
}

/// Mark all one-time keys as published (after a successful upload).
pub fn mark_keys_published(vault: Vault) -> Vault {
  Vault(..vault, account: olm.mark_published(vault.account))
}

// --- Signing -----------------------------------------------------------

/// Add this device's signature to a JSON object, per Matrix "Signing JSON":
/// canonicalise with `signatures`/`unsigned` removed, sign with the Ed25519
/// device key, then attach under `signatures`.
pub fn sign(vault: Vault, value: CanonicalJson) -> CanonicalJson {
  let fields = case value {
    JsonObject(entries) -> entries
    _ -> []
  }
  let unsigned =
    list.filter(fields, fn(entry) {
      entry.0 != "signatures" && entry.0 != "unsigned"
    })
  let canonical = p.canonical_json(JsonObject(unsigned))
  let signature =
    p.ed25519_sign(
      vault.account.signing.private,
      vault.account.signing.public,
      <<canonical:utf8>>,
    )
  let signatures =
    JsonObject([
      #(
        vault.user_id,
        JsonObject([
          #(
            "ed25519:" <> vault.device_id,
            JsonString(p.encode_base64(signature)),
          ),
        ]),
      ),
    ])
  JsonObject(list.append(unsigned, [#("signatures", signatures)]))
}

/// Verify an Ed25519 signature over a canonical JSON object. `object` is the
/// signed structure as canonical JSON (its `signatures`/`unsigned` fields are
/// ignored); `key` is the signer's Ed25519 public key (base64).
pub fn verify(
  object: CanonicalJson,
  key: String,
  signature: String,
) -> Bool {
  let fields = case object {
    JsonObject(entries) -> entries
    _ -> []
  }
  let unsigned =
    list.filter(fields, fn(entry) {
      entry.0 != "signatures" && entry.0 != "unsigned"
    })
  let canonical = p.canonical_json(JsonObject(unsigned))
  case p.decode_base64(key), p.decode_base64(signature) {
    Ok(key_bytes), Ok(sig_bytes) ->
      p.ed25519_verify(key_bytes, <<canonical:utf8>>, sig_bytes)
    _, _ -> False
  }
}

// --- Olm session establishment -----------------------------------------

/// Establish an outbound Olm session to a peer device from its claimed
/// Curve25519 identity key and a claimed one-time key (both base64). Stored
/// keyed by the peer's identity key.
pub fn establish_olm(
  vault: Vault,
  peer_identity peer_identity: String,
  peer_one_time peer_one_time: String,
) -> Result(Vault, Nil) {
  use session <- result.try(olm.create_outbound(
    vault.account,
    their_identity: peer_identity,
    their_one_time: peer_one_time,
  ))
  Ok(Vault(
    ..vault,
    olm_sessions: dict.insert(vault.olm_sessions, peer_identity, session),
  ))
}

/// True if we already hold an Olm session for this peer identity key.
pub fn has_olm_session(vault: Vault, peer_identity: String) -> Bool {
  dict.has_key(vault.olm_sessions, peer_identity)
}

/// Wrap a plaintext event for one device as an `m.olm.v1` `m.room.encrypted`
/// to-device content. Requires an established Olm session for `peer_identity`.
/// `peer_ed25519` is the recipient's signing key (base64).
pub fn encrypt_olm(
  vault: Vault,
  peer_identity peer_identity: String,
  recipient_user recipient_user: String,
  recipient_ed25519 recipient_ed25519: String,
  event_type event_type: String,
  content content: CanonicalJson,
) -> Result(#(Vault, Json), Nil) {
  use session <- result.try(dict.get(vault.olm_sessions, peer_identity))
  let #(our_ed25519, our_curve25519) = identity_keys(vault)

  let payload =
    JsonObject([
      #("type", JsonString(event_type)),
      #("content", content),
      #("sender", JsonString(vault.user_id)),
      #("recipient", JsonString(recipient_user)),
      #(
        "recipient_keys",
        JsonObject([#("ed25519", JsonString(recipient_ed25519))]),
      ),
      #("keys", JsonObject([#("ed25519", JsonString(our_ed25519))])),
    ])

  let #(session, message_type, body) =
    olm.encrypt(session, <<p.canonical_json(payload):utf8>>)
  let type_int = case message_type {
    olm.PreKeyMessage -> 0
    olm.NormalMessage -> 1
  }

  let content =
    json.object([
      #("algorithm", json.string(olm_algorithm)),
      #("sender_key", json.string(our_curve25519)),
      #(
        "ciphertext",
        json.object([
          #(
            peer_identity,
            json.object([
              #("type", json.int(type_int)),
              #("body", json.string(body)),
            ]),
          ),
        ]),
      ),
    ])
  Ok(#(
    Vault(
      ..vault,
      olm_sessions: dict.insert(vault.olm_sessions, peer_identity, session),
    ),
    content,
  ))
}

/// The decrypted plaintext of an Olm to-device message.
pub type DecryptedOlm {
  DecryptedOlm(event_type: String, content: Dynamic, sender_curve25519: String)
}

/// Decrypt an incoming `m.olm.v1` to-device `m.room.encrypted` content.
/// Establishes a new inbound session from a pre-key message if needed
/// (consuming a one-time key). `sender_curve25519` comes from the event's
/// `sender_key`; `ciphertext` is the event's `ciphertext` object.
pub fn decrypt_olm(
  vault: Vault,
  sender_curve25519 sender_curve25519: String,
  ciphertext ciphertext: Dynamic,
) -> Result(#(Vault, DecryptedOlm), Nil) {
  let #(our_ed25519, our_curve25519) = identity_keys(vault)
  use #(message_type, body) <- result.try(our_ciphertext(
    ciphertext,
    our_curve25519,
  ))

  use #(vault, plaintext) <- result.try(case message_type {
    1 -> decrypt_existing_olm(vault, sender_curve25519, body)
    0 -> decrypt_or_create_olm(vault, sender_curve25519, body)
    _ -> Error(Nil)
  })

  use payload <- result.try(parse_olm_payload(plaintext))
  // Spec validation: the decrypted content must claim us as the recipient
  // and name our device's signing key, otherwise it MUST be discarded. This
  // stops an attacker from replaying an event aimed at a different device.
  use <- check(payload.recipient == vault.user_id)
  use <- check(payload.recipient_ed25519 == our_ed25519)
  Ok(#(vault, DecryptedOlm(payload.event_type, payload.content, sender_curve25519)))
}

fn decrypt_existing_olm(
  vault: Vault,
  sender_curve25519: String,
  body: String,
) -> Result(#(Vault, BitArray), Nil) {
  use session <- result.try(dict.get(vault.olm_sessions, sender_curve25519))
  use #(session, plaintext) <- result.try(olm.decrypt(
    session,
    olm.NormalMessage,
    body,
  ))
  Ok(#(store_olm(vault, sender_curve25519, session), plaintext))
}

fn decrypt_or_create_olm(
  vault: Vault,
  sender_curve25519: String,
  body: String,
) -> Result(#(Vault, BitArray), Nil) {
  // Reuse an existing session if this pre-key message matches it.
  let existing =
    dict.get(vault.olm_sessions, sender_curve25519)
    |> result.try(fn(session) {
      case olm.matches_inbound(session, body) {
        True -> Ok(session)
        False -> Error(Nil)
      }
    })
  case existing {
    Ok(session) ->
      case olm.decrypt(session, olm.PreKeyMessage, body) {
        Ok(#(session, plaintext)) ->
          Ok(#(store_olm(vault, sender_curve25519, session), plaintext))
        Error(_) -> Error(Nil)
      }
    Error(_) -> {
      use inbound <- result.try(olm.create_inbound(
        vault.account,
        their_identity: sender_curve25519,
        body: body,
      ))
      let vault = Vault(..vault, account: inbound.account)
      Ok(#(store_olm(vault, sender_curve25519, inbound.session), inbound.plaintext))
    }
  }
}

fn store_olm(vault: Vault, peer: String, session: olm.Session) -> Vault {
  Vault(..vault, olm_sessions: dict.insert(vault.olm_sessions, peer, session))
}

// --- Megolm room sessions ----------------------------------------------

/// Ensure an outbound Megolm session exists for a room, creating one if not.
/// Returns the vault and the session ID.
pub fn ensure_room_session(vault: Vault, room_id: String) -> #(Vault, String) {
  case dict.get(vault.outbound_group, room_id) {
    Ok(session) -> #(vault, megolm.outbound_id(session))
    Error(_) -> {
      let session = megolm.create_outbound()
      let vault =
        Vault(
          ..vault,
          outbound_group: dict.insert(vault.outbound_group, room_id, session),
        )
      #(vault, megolm.outbound_id(session))
    }
  }
}

/// The `m.room_key` content that shares a room's outbound session, to be
/// encrypted to each recipient device with `encrypt_olm`. Also registers the
/// session as inbound so we can read back our own messages.
pub fn room_key(vault: Vault, room_id: String) -> Result(#(Vault, CanonicalJson), Nil) {
  use session <- result.try(dict.get(vault.outbound_group, room_id))
  let session_key = megolm.outbound_session_key(session)
  let vault = case megolm.import_inbound(session_key) {
    Ok(inbound) ->
      Vault(
        ..vault,
        inbound_group: dict.insert(
          vault.inbound_group,
          megolm.inbound_id(inbound),
          inbound,
        ),
      )
    Error(_) -> vault
  }
  let content =
    JsonObject([
      #("algorithm", JsonString(megolm_algorithm)),
      #("room_id", JsonString(room_id)),
      #("session_id", JsonString(megolm.outbound_id(session))),
      #("session_key", JsonString(session_key)),
    ])
  Ok(#(vault, content))
}

/// Encrypt a room event with the room's outbound Megolm session, producing
/// `m.megolm.v1` `m.room.encrypted` content. Call `ensure_room_session` and
/// share the key first.
pub fn encrypt_room_event(
  vault: Vault,
  room_id room_id: String,
  event_type event_type: String,
  content content: CanonicalJson,
) -> Result(#(Vault, Json), Nil) {
  use session <- result.try(dict.get(vault.outbound_group, room_id))
  let #(_our_ed25519, our_curve25519) = identity_keys(vault)

  let plaintext =
    JsonObject([
      #("type", JsonString(event_type)),
      #("content", content),
      #("room_id", JsonString(room_id)),
    ])
  let #(session, body) =
    megolm.encrypt(session, <<p.canonical_json(plaintext):utf8>>)

  let encrypted =
    json.object([
      #("algorithm", json.string(megolm_algorithm)),
      #("sender_key", json.string(our_curve25519)),
      #("session_id", json.string(megolm.outbound_id(session))),
      #("device_id", json.string(vault.device_id)),
      #("ciphertext", json.string(body)),
    ])
  Ok(#(
    Vault(
      ..vault,
      outbound_group: dict.insert(vault.outbound_group, room_id, session),
    ),
    encrypted,
  ))
}

/// Store an inbound Megolm session received via `m.room_key`. `key_content`
/// is the decrypted `m.room_key` content.
pub fn add_inbound_session(
  vault: Vault,
  key_content: Dynamic,
) -> Result(Vault, Nil) {
  use shared <- result.try(decode_room_key(key_content))
  use inbound <- result.try(megolm.import_inbound(shared.session_key))
  // Refuse to overwrite a session we already have at a lower index.
  let keep = case dict.get(vault.inbound_group, shared.session_id) {
    Ok(existing) ->
      megolm.inbound_first_index(existing)
      <= megolm.inbound_first_index(inbound)
    Error(_) -> False
  }
  case keep {
    True -> Ok(vault)
    False ->
      Ok(Vault(
        ..vault,
        inbound_group: dict.insert(
          vault.inbound_group,
          shared.session_id,
          inbound,
        ),
      ))
  }
}

/// A decrypted room event.
pub type DecryptedEvent {
  DecryptedEvent(event_type: String, content: Dynamic, room_id: String)
}

/// Decrypt an `m.megolm.v1` `m.room.encrypted` event. Rejects replays (a
/// ratchet index already decrypted for the session) and events whose payload
/// `room_id` disagrees with the event's room.
pub fn decrypt_room_event(
  vault: Vault,
  room_id room_id: String,
  content content: Dynamic,
) -> Result(#(Vault, DecryptedEvent), Nil) {
  use encrypted <- result.try(decode_encrypted(content))
  use inbound <- result.try(dict.get(vault.inbound_group, encrypted.session_id))
  use #(inbound, index, plaintext) <- result.try(megolm.decrypt(
    inbound,
    encrypted.ciphertext,
  ))
  // Store the cache-advanced session back so the next message is cheap.
  let vault =
    Vault(
      ..vault,
      inbound_group: dict.insert(
        vault.inbound_group,
        encrypted.session_id,
        inbound,
      ),
    )

  // Replay protection.
  let seen = dict.get(vault.seen, encrypted.session_id) |> result.unwrap(set.new())
  use <- check(!set.contains(seen, index))
  let vault =
    Vault(
      ..vault,
      seen: dict.insert(vault.seen, encrypted.session_id, set.insert(seen, index)),
    )

  use decrypted <- result.try(parse_megolm_plaintext(plaintext))
  use <- check(decrypted.room_id == room_id)
  Ok(#(vault, decrypted))
}

// --- Wire decoding -----------------------------------------------------

fn our_ciphertext(
  ciphertext: Dynamic,
  our_curve25519: String,
) -> Result(#(Int, String), Nil) {
  let decoder = {
    use type_int <- decode.field("type", decode.int)
    use body <- decode.field("body", decode.string)
    decode.success(#(type_int, body))
  }
  decode.run(ciphertext, decode.at([our_curve25519], decoder))
  |> result.replace_error(Nil)
}

type OlmPayload {
  OlmPayload(
    event_type: String,
    content: Dynamic,
    recipient: String,
    recipient_ed25519: String,
  )
}

fn parse_olm_payload(plaintext: BitArray) -> Result(OlmPayload, Nil) {
  let decoder = {
    use event_type <- decode.field("type", decode.string)
    use content <- decode.field("content", decode.dynamic)
    use recipient <- decode.optional_field("recipient", "", decode.string)
    use recipient_ed25519 <- decode.optional_field(
      "recipient_keys",
      "",
      decode.at(["ed25519"], decode.string),
    )
    decode.success(OlmPayload(
      event_type:,
      content:,
      recipient:,
      recipient_ed25519:,
    ))
  }
  parse_json_bits(plaintext, decoder)
}

type RoomKey {
  RoomKey(session_id: String, session_key: String)
}

fn decode_room_key(content: Dynamic) -> Result(RoomKey, Nil) {
  let decoder = {
    use session_id <- decode.field("session_id", decode.string)
    use session_key <- decode.field("session_key", decode.string)
    decode.success(RoomKey(session_id:, session_key:))
  }
  decode.run(content, decoder) |> result.replace_error(Nil)
}

type Encrypted {
  Encrypted(session_id: String, ciphertext: String)
}

fn decode_encrypted(content: Dynamic) -> Result(Encrypted, Nil) {
  let decoder = {
    use session_id <- decode.field("session_id", decode.string)
    use ciphertext <- decode.field("ciphertext", decode.string)
    decode.success(Encrypted(session_id:, ciphertext:))
  }
  decode.run(content, decoder) |> result.replace_error(Nil)
}

fn parse_megolm_plaintext(plaintext: BitArray) -> Result(DecryptedEvent, Nil) {
  let decoder = {
    use event_type <- decode.field("type", decode.string)
    use content <- decode.field("content", decode.dynamic)
    use room_id <- decode.optional_field("room_id", "", decode.string)
    decode.success(DecryptedEvent(event_type:, content:, room_id:))
  }
  parse_json_bits(plaintext, decoder)
}

fn parse_json_bits(data: BitArray, decoder: Decoder(t)) -> Result(t, Nil) {
  case bit_array.to_string(data) {
    Ok(text) -> json.parse(text, decoder) |> result.replace_error(Nil)
    Error(_) -> Error(Nil)
  }
}

// --- Canonical JSON -> gleam/json --------------------------------------

fn to_json(value: CanonicalJson) -> Json {
  case value {
    JsonNull -> json.null()
    JsonBool(b) -> json.bool(b)
    JsonInt(i) -> json.int(i)
    JsonString(s) -> json.string(s)
    JsonArray(items) -> json.preprocessed_array(list.map(items, to_json))
    JsonObject(entries) ->
      json.object(list.map(entries, fn(e) { #(e.0, to_json(e.1)) }))
  }
}

fn check(condition: Bool, continue: fn() -> Result(a, Nil)) -> Result(a, Nil) {
  case condition {
    True -> continue()
    False -> Error(Nil)
  }
}

// --- Persistence -------------------------------------------------------

/// Serialise the entire vault to JSON for encrypted-at-rest storage.
pub fn to_json_string(vault: Vault) -> String {
  json.to_string(
    json.object([
      #("user_id", json.string(vault.user_id)),
      #("device_id", json.string(vault.device_id)),
      #("account", olm.account_to_json(vault.account)),
      #(
        "olm",
        json.object(
          dict.to_list(vault.olm_sessions)
          |> list.map(fn(e) { #(e.0, olm.session_to_json(e.1)) }),
        ),
      ),
      #(
        "inbound",
        json.object(
          dict.to_list(vault.inbound_group)
          |> list.map(fn(e) { #(e.0, json.string(megolm.export_inbound(e.1))) }),
        ),
      ),
      #(
        "outbound",
        json.object(
          dict.to_list(vault.outbound_group)
          |> list.map(fn(e) { #(e.0, json.string(megolm.pickle_outbound(e.1))) }),
        ),
      ),
      #(
        "seen",
        json.object(
          dict.to_list(vault.seen)
          |> list.map(fn(e) {
            #(e.0, json.array(set.to_list(e.1), json.int))
          }),
        ),
      ),
    ]),
  )
}

/// Restore a vault produced by `to_json_string`.
pub fn from_json_string(text: String) -> Result(Vault, Nil) {
  let session_pairs = decode.dict(decode.string, olm.session_decoder())
  let string_pairs = decode.dict(decode.string, decode.string)
  let seen_pairs = decode.dict(decode.string, decode.list(decode.int))
  let decoder = {
    use user_id <- decode.field("user_id", decode.string)
    use device_id <- decode.field("device_id", decode.string)
    use account <- decode.field("account", olm.account_decoder())
    use olm_sessions <- decode.field("olm", session_pairs)
    use inbound_raw <- decode.field("inbound", string_pairs)
    use outbound_raw <- decode.field("outbound", string_pairs)
    use seen_raw <- decode.field("seen", seen_pairs)
    decode.success(#(
      user_id,
      device_id,
      account,
      olm_sessions,
      inbound_raw,
      outbound_raw,
      seen_raw,
    ))
  }
  use parsed <- result.try(
    json.parse(text, decoder) |> result.replace_error(Nil),
  )
  let #(user_id, device_id, account, olm_sessions, inbound_raw, outbound_raw, seen_raw) =
    parsed

  use inbound_group <- result.try(
    inbound_raw
    |> dict.to_list
    |> list.try_map(fn(e) {
      megolm.import_exported(e.1) |> result.map(fn(s) { #(e.0, s) })
    })
    |> result.map(dict.from_list),
  )
  use outbound_group <- result.try(
    outbound_raw
    |> dict.to_list
    |> list.try_map(fn(e) {
      megolm.unpickle_outbound(e.1) |> result.map(fn(s) { #(e.0, s) })
    })
    |> result.map(dict.from_list),
  )
  let seen =
    seen_raw
    |> dict.to_list
    |> list.map(fn(e) { #(e.0, set.from_list(e.1)) })
    |> dict.from_list

  Ok(Vault(
    user_id:,
    device_id:,
    account:,
    olm_sessions:,
    inbound_group:,
    outbound_group:,
    seen:,
  ))
}
