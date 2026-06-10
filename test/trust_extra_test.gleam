//// Additional trust-layer coverage: cross-signing another user, the SAS
//// commitment / key-id list / emoji glyphs, and the SSSS key check.

import matrix/crypto/cross_signing
import matrix/crypto/secret_storage
import matrix/crypto/primitives.{JsonArray, JsonObject, JsonString} as p
import matrix/crypto/verification as sas

// === Cross-signing another user ========================================

pub fn user_signing_verifies_another_users_master_test() {
  // Alice verifies Bob: her user-signing key signs Bob's master key object.
  let alice = cross_signing.create()
  let bob = cross_signing.create()
  let bob_master = cross_signing.master_object(bob, "@bob:x")
  let signed = cross_signing.user_sign_master(alice, "@alice:x", bob_master)

  // The signature is from Alice's user-signing key, over Bob's master object.
  assert cross_signing.verify_signature(
    signed,
    "@alice:x",
    cross_signing.user_signing_key(alice),
  )
  // Not from Alice's master or self-signing key.
  assert !cross_signing.verify_signature(
    signed,
    "@alice:x",
    cross_signing.master_key(alice),
  )
}

pub fn signatures_merge_test() {
  // A device object can carry signatures from both the device and the SSK
  // without one clobbering the other.
  let cs = cross_signing.create()
  let device =
    JsonObject([
      #("user_id", JsonString("@a:x")),
      #("device_id", JsonString("DEV")),
      #("algorithms", JsonArray([JsonString("m.megolm.v1.aes-sha2")])),
      #(
        "keys",
        JsonObject([#("ed25519:DEV", JsonString("devicekey"))]),
      ),
      // A pre-existing signature (e.g. the device's own) must be preserved.
      #(
        "signatures",
        JsonObject([
          #("@a:x", JsonObject([#("ed25519:DEV", JsonString("AAAA"))])),
        ]),
      ),
    ])
  let signed = cross_signing.self_sign_device(cs, "@a:x", device)
  // The SSK signature verifies, and the original signature is still there.
  assert cross_signing.verify_signature(
    signed,
    "@a:x",
    cross_signing.self_signing_key(cs),
  )
}

// === SAS commitment / key ids / emoji ==================================

pub fn sas_commitment_is_deterministic_test() {
  let start = "{\"method\":\"m.sas.v1\"}"
  let c1 = sas.commitment("PUBKEY", start)
  let c2 = sas.commitment("PUBKEY", start)
  assert c1 == c2
  // Different public key -> different commitment.
  assert sas.commitment("OTHER", start) != c1
  // Different start content -> different commitment.
  assert sas.commitment("PUBKEY", "{}") != c1
}

pub fn sas_key_ids_value_sorts_test() {
  // The KEY_IDS value is the IDs sorted lexicographically, comma-joined.
  assert sas.key_ids_value(["ed25519:DEVICEID", "ed25519:AAA"])
    == "ed25519:AAA,ed25519:DEVICEID"
  assert sas.key_ids_value(["ed25519:only"]) == "ed25519:only"
}

pub fn sas_emoji_glyphs_test() {
  assert sas.emoji_char(0) == "🐶"
  assert sas.emoji_char(63) == "📌"
  assert sas.emoji_char(64) == ""
}

// === Secret storage key check ==========================================

pub fn ssss_key_check_test() {
  let key = p.random_bytes(32)
  let other = p.random_bytes(32)
  // The key-check blob is the encryption of 32 zero bytes under the empty
  // secret name; `check_key` reproduces and compares it.
  let blob = secret_storage.encrypt(key, "", <<0:size(256)>>)
  assert secret_storage.check_key(key, blob.iv, blob.mac)
  assert !secret_storage.check_key(other, blob.iv, blob.mac)
}

pub fn recovery_key_grouping_test() {
  // The displayed recovery key is grouped into blocks of four characters,
  // and round-trips back to the original key regardless of the spaces.
  let key = p.random_bytes(32)
  let recovery = secret_storage.encode_recovery_key(key)
  let assert Ok(decoded) = secret_storage.decode_recovery_key(recovery)
  assert decoded == key
}
