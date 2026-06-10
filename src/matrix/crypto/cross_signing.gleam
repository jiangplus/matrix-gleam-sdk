//// Cross-signing: the trust root that lets "verify a person once" stand in
//// for "verify each of their devices". A user holds three Ed25519 keys:
////
////   • Master (MSK)        — the user's cross-signing identity.
////   • Self-Signing (SSK)  — signs the user's own devices; signed by the MSK.
////   • User-Signing (USK)  — signs *other* users' master keys; signed by the MSK.
////
//// Verifying Bob means signing his MSK with your USK. Because his MSK has
//// signed his SSK and his SSK has signed his devices, that one signature
//// transitively trusts all of Bob's cross-signed devices.
////
//// This module builds the signed key objects and signatures; the HTTP
//// wiring (`/keys/device_signing/upload`, `/keys/signatures/upload`) lives
//// in `matrix/e2ee`.

import gleam/dynamic/decode.{type Decoder}
import gleam/json.{type Json as GJson}
import gleam/list
import gleam/option.{type Option, None, Some}
import gleam/result
import matrix/crypto/olm.{type KeyPair, KeyPair}
import matrix/crypto/primitives.{
  type Json, JsonArray, JsonObject, JsonString,
} as p

/// A user's three cross-signing keypairs.
pub type CrossSigning {
  CrossSigning(master: KeyPair, self_signing: KeyPair, user_signing: KeyPair)
}

/// Generate a fresh cross-signing identity.
pub fn create() -> CrossSigning {
  CrossSigning(
    master: ed25519_keypair(),
    self_signing: ed25519_keypair(),
    user_signing: ed25519_keypair(),
  )
}

fn ed25519_keypair() -> KeyPair {
  let #(private, public) = p.ed25519_generate()
  KeyPair(private, public)
}

/// Public master key (base64) — the user's cross-signing fingerprint.
pub fn master_key(cs: CrossSigning) -> String {
  p.encode_base64(cs.master.public)
}

pub fn self_signing_key(cs: CrossSigning) -> String {
  p.encode_base64(cs.self_signing.public)
}

pub fn user_signing_key(cs: CrossSigning) -> String {
  p.encode_base64(cs.user_signing.public)
}

// --- Upload payload ----------------------------------------------------

/// The body for `POST /keys/device_signing/upload`: the three public key
/// objects, with the SSK and USK signed by the master key. This call needs
/// User-Interactive Authentication, so pass the `auth` dict (built like
/// `register_with_token`'s loop) on the retry after a 401; `None` on the
/// first attempt.
pub fn upload_payload(
  cs: CrossSigning,
  user_id: String,
  auth: Option(GJson),
) -> GJson {
  let master = key_object(user_id, "master", cs.master.public)
  let self_signing =
    sign_object(
      cs.master,
      user_id,
      key_object(user_id, "self_signing", cs.self_signing.public),
    )
  let user_signing =
    sign_object(
      cs.master,
      user_id,
      key_object(user_id, "user_signing", cs.user_signing.public),
    )
  let base = [
    #("master_key", p.to_gleam_json(master)),
    #("self_signing_key", p.to_gleam_json(self_signing)),
    #("user_signing_key", p.to_gleam_json(user_signing)),
  ]
  let fields = case auth {
    Some(auth) -> [#("auth", auth), ..base]
    None -> base
  }
  json.object(fields)
}

/// The unsigned master `CrossSigningKey` object (the user's public identity).
pub fn master_object(cs: CrossSigning, user_id: String) -> Json {
  key_object(user_id, "master", cs.master.public)
}

/// The self-signing key object, signed by the master key.
pub fn self_signing_object(cs: CrossSigning, user_id: String) -> Json {
  sign_object(
    cs.master,
    user_id,
    key_object(user_id, "self_signing", cs.self_signing.public),
  )
}

/// The user-signing key object, signed by the master key.
pub fn user_signing_object(cs: CrossSigning, user_id: String) -> Json {
  sign_object(
    cs.master,
    user_id,
    key_object(user_id, "user_signing", cs.user_signing.public),
  )
}

/// Sign a device object with the self-signing key, returning the signed
/// `CanonicalJson` (the value `sign_device` wraps for upload).
pub fn self_sign_device(
  cs: CrossSigning,
  user_id: String,
  device_object: Json,
) -> Json {
  sign_object(cs.self_signing, user_id, device_object)
}

/// Sign another user's master key object with our user-signing key — the act
/// of verifying that user. Returns the signed `CanonicalJson` (the value
/// `sign_user` wraps for upload).
pub fn user_sign_master(
  cs: CrossSigning,
  our_user_id: String,
  their_master_object: Json,
) -> Json {
  sign_object(cs.user_signing, our_user_id, their_master_object)
}

/// Build the `CrossSigningKey` object (unsigned) for one key.
fn key_object(user_id: String, usage: String, public: BitArray) -> Json {
  let id = "ed25519:" <> p.encode_base64(public)
  JsonObject([
    #("user_id", JsonString(user_id)),
    #("usage", JsonArray([JsonString(usage)])),
    #("keys", JsonObject([#(id, JsonString(p.encode_base64(public)))])),
  ])
}

// --- Signing devices and other users -----------------------------------

/// Sign one of our own devices with the self-signing key. `device_object`
/// is that device's `DeviceKeys` as canonical JSON (e.g. from
/// `crypto.device_keys` re-parsed, or rebuilt). Returns the
/// `/keys/signatures/upload` body: `{ user_id: { device_id: <signed> } }`.
pub fn sign_device(
  cs: CrossSigning,
  user_id: String,
  device_id: String,
  device_object: Json,
) -> GJson {
  let signed = sign_object(cs.self_signing, user_id, device_object)
  json.object([
    #(user_id, json.object([#(device_id, p.to_gleam_json(signed))])),
  ])
}

/// Cross-sign another user's master key with our user-signing key — i.e.
/// mark that user as verified. `their_master` is their master
/// `CrossSigningKey` object as canonical JSON. Returns the
/// `/keys/signatures/upload` body.
pub fn sign_user(
  cs: CrossSigning,
  our_user_id: String,
  their_user_id: String,
  their_master_key: String,
  their_master: Json,
) -> GJson {
  let signed = sign_object(cs.user_signing, our_user_id, their_master)
  json.object([
    #(
      their_user_id,
      json.object([#("ed25519:" <> their_master_key, p.to_gleam_json(signed))]),
    ),
  ])
}

/// Sign `object` with `signer`, attaching the signature under
/// `signatures[user_id]["ed25519:<signer_public>"]`. Existing signatures are
/// preserved.
fn sign_object(signer: KeyPair, user_id: String, object: Json) -> Json {
  let fields = case object {
    JsonObject(entries) -> entries
    _ -> []
  }
  let unsigned =
    list.filter(fields, fn(e) { e.0 != "signatures" && e.0 != "unsigned" })
  let canonical = p.canonical_json(JsonObject(unsigned))
  let signature =
    p.ed25519_sign(signer.private, signer.public, <<canonical:utf8>>)
  let key_id = "ed25519:" <> p.encode_base64(signer.public)
  let new_entry = #(key_id, JsonString(p.encode_base64(signature)))

  // Merge into any existing signatures for this user.
  let existing = case list.key_find(fields, "signatures") {
    Ok(JsonObject(sigs)) -> sigs
    _ -> []
  }
  let user_keys = case list.key_find(existing, user_id) {
    Ok(JsonObject(keys)) -> keys
    _ -> []
  }
  let merged_user = JsonObject(list.append(user_keys, [new_entry]))
  let merged = list.key_set(existing, user_id, merged_user)
  JsonObject(list.append(unsigned, [#("signatures", JsonObject(merged))]))
}

// --- Verification of a cross-signing chain -----------------------------

/// Verify that `signed` carries a valid Ed25519 signature from `signer_key`
/// (base64 public key) under `signatures[signer_user]["ed25519:<signer_key>"]`.
/// Used to walk the trust chain: device ← SSK ← MSK ← (your USK).
pub fn verify_signature(
  signed: Json,
  signer_user: String,
  signer_key: String,
) -> Bool {
  let fields = case signed {
    JsonObject(entries) -> entries
    _ -> []
  }
  let signature =
    list.key_find(fields, "signatures")
    |> result.try(fn(sigs) {
      case sigs {
        JsonObject(users) -> list.key_find(users, signer_user)
        _ -> Error(Nil)
      }
    })
    |> result.try(fn(user_sigs) {
      case user_sigs {
        JsonObject(keys) -> list.key_find(keys, "ed25519:" <> signer_key)
        _ -> Error(Nil)
      }
    })
  let unsigned =
    list.filter(fields, fn(e) { e.0 != "signatures" && e.0 != "unsigned" })
  let canonical = p.canonical_json(JsonObject(unsigned))
  case signature, p.decode_base64(signer_key) {
    Ok(JsonString(sig_b64)), Ok(key_bytes) ->
      case p.decode_base64(sig_b64) {
        Ok(sig) -> p.ed25519_verify(key_bytes, <<canonical:utf8>>, sig)
        Error(_) -> False
      }
    _, _ -> False
  }
}

// --- Persistence -------------------------------------------------------

pub fn to_json(cs: CrossSigning) -> GJson {
  json.object([
    #("master_priv", json.string(p.encode_base64(cs.master.private))),
    #("master_pub", json.string(p.encode_base64(cs.master.public))),
    #("ssk_priv", json.string(p.encode_base64(cs.self_signing.private))),
    #("ssk_pub", json.string(p.encode_base64(cs.self_signing.public))),
    #("usk_priv", json.string(p.encode_base64(cs.user_signing.private))),
    #("usk_pub", json.string(p.encode_base64(cs.user_signing.public))),
  ])
}

pub fn decoder() -> Decoder(CrossSigning) {
  use master_priv <- decode.field("master_priv", bits())
  use master_pub <- decode.field("master_pub", bits())
  use ssk_priv <- decode.field("ssk_priv", bits())
  use ssk_pub <- decode.field("ssk_pub", bits())
  use usk_priv <- decode.field("usk_priv", bits())
  use usk_pub <- decode.field("usk_pub", bits())
  decode.success(CrossSigning(
    master: KeyPair(master_priv, master_pub),
    self_signing: KeyPair(ssk_priv, ssk_pub),
    user_signing: KeyPair(usk_priv, usk_pub),
  ))
}

fn bits() -> Decoder(BitArray) {
  use text <- decode.then(decode.string)
  case p.decode_base64(text) {
    Ok(data) -> decode.success(data)
    Error(_) -> decode.failure(<<>>, "base64")
  }
}
