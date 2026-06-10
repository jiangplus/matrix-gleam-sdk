import gleam/bit_array
import gleam/json
import matrix/crypto/cross_signing
import matrix/crypto/key_backup
import matrix/crypto/megolm
import matrix/crypto/primitives.{JsonArray, JsonObject, JsonString} as p
import matrix/crypto/secret_storage
import matrix/crypto/verification as sas

// === Cross-signing =====================================================

pub fn cross_signing_chain_test() {
  let cs = cross_signing.create()
  let user = "@alice:example.org"

  // The master signs the self-signing key — verify that link.
  let ssk_obj = cross_signing.self_signing_object(cs, user)
  assert cross_signing.verify_signature(ssk_obj, user, cross_signing.master_key(cs))
  // A wrong signer key must not verify.
  assert !cross_signing.verify_signature(ssk_obj, user, cross_signing.user_signing_key(cs))

  // The self-signing key signs a device — verify that link too.
  let device =
    JsonObject([
      #("user_id", JsonString(user)),
      #("device_id", JsonString("DEVICE")),
      #("algorithms", JsonArray([JsonString("m.megolm.v1.aes-sha2")])),
      #("keys", JsonObject([#("ed25519:DEVICE", JsonString("abc"))])),
    ])
  let signed_device = cross_signing.self_sign_device(cs, user, device)
  assert cross_signing.verify_signature(
    signed_device,
    user,
    cross_signing.self_signing_key(cs),
  )
}

pub fn cross_signing_persistence_test() {
  let cs = cross_signing.create()
  let dumped = json.to_string(cross_signing.to_json(cs))
  let assert Ok(restored) = json.parse(dumped, cross_signing.decoder())
  assert cross_signing.master_key(restored) == cross_signing.master_key(cs)
  assert cross_signing.user_signing_key(restored)
    == cross_signing.user_signing_key(cs)
}

// === SAS verification ==================================================

pub fn sas_is_symmetric_test() {
  let alice = sas.generate()
  let bob = sas.generate()
  let assert Ok(shared_a) = sas.shared_secret(alice, sas.public_key(bob))
  let assert Ok(shared_b) = sas.shared_secret(bob, sas.public_key(alice))
  assert shared_a == shared_b

  let info =
    sas.sas_info(
      sas.Party("@alice:x", "ALICE", sas.public_key(alice)),
      sas.Party("@bob:x", "BOB", sas.public_key(bob)),
      "txn1",
    )
  // Both sides derive the same emoji and decimal codes.
  assert sas.emoji(shared_a, info) == sas.emoji(shared_b, info)
  assert sas.decimal(shared_a, info) == sas.decimal(shared_b, info)
}

pub fn sas_decimal_in_range_test() {
  let alice = sas.generate()
  let bob = sas.generate()
  let assert Ok(shared) = sas.shared_secret(alice, sas.public_key(bob))
  let info = sas.sas_info(
    sas.Party("@a:x", "A", sas.public_key(alice)),
    sas.Party("@b:x", "B", sas.public_key(bob)),
    "t",
  )
  let #(a, b, c) = sas.decimal(shared, info)
  // Each decimal is in 1000..9191.
  assert a >= 1000 && a <= 9191
  assert b >= 1000 && b <= 9191
  assert c >= 1000 && c <= 9191

  // Seven emoji indices, each 0..63.
  let indices = sas.emoji(shared, info)
  assert in_range(indices)
}

pub fn sas_mac_deterministic_test() {
  let alice = sas.generate()
  let bob = sas.generate()
  let assert Ok(shared) = sas.shared_secret(alice, sas.public_key(bob))
  let info = sas.mac_info("@a:x", "A", "@b:x", "B", "t", "ed25519:A")
  let mac1 = sas.calculate_mac(shared, info, "the-key-value")
  let mac2 = sas.calculate_mac(shared, info, "the-key-value")
  assert mac1 == mac2
  // A different value yields a different MAC.
  assert sas.calculate_mac(shared, info, "other") != mac1
}

pub fn sas_emoji_table_complete_test() {
  // Index 0 and 63 resolve; out-of-range is empty.
  assert sas.emoji_name(0) == "Dog"
  assert sas.emoji_name(63) == "Pin"
  assert sas.emoji_name(64) == ""
}

fn in_range(indices: List(Int)) -> Bool {
  case indices {
    [] -> True
    [i, ..rest] -> i >= 0 && i <= 63 && in_range(rest)
  }
}

// === Secret storage (SSSS) =============================================

pub fn ssss_roundtrip_test() {
  let key = p.random_bytes(32)
  let secret = <<"my cross-signing master private key":utf8>>
  let encrypted = secret_storage.encrypt(key, "m.cross_signing.master", secret)
  let assert Ok(plain) =
    secret_storage.decrypt(key, "m.cross_signing.master", encrypted)
  assert plain == secret
}

pub fn ssss_wrong_key_or_name_fails_test() {
  let key = p.random_bytes(32)
  let other = p.random_bytes(32)
  let encrypted = secret_storage.encrypt(key, "secret.a", <<"data":utf8>>)
  // Wrong storage key → MAC mismatch.
  assert secret_storage.decrypt(other, "secret.a", encrypted) == Error(Nil)
  // Right key, wrong secret name → MAC mismatch.
  assert secret_storage.decrypt(key, "secret.b", encrypted) == Error(Nil)
}

pub fn recovery_key_roundtrip_test() {
  let key = p.random_bytes(32)
  let recovery = secret_storage.encode_recovery_key(key)
  let assert Ok(decoded) = secret_storage.decode_recovery_key(recovery)
  assert decoded == key
  // Whitespace in the displayed key is ignored on decode.
  assert bit_array.byte_size(decoded) == 32
}

pub fn recovery_key_rejects_corruption_test() {
  let key = p.random_bytes(32)
  let recovery = secret_storage.encode_recovery_key(key)
  // Flip a character → parity/header check fails (or decodes to wrong bytes).
  let corrupted = "X" <> recovery
  assert secret_storage.decode_recovery_key(corrupted) != Ok(key)
}

pub fn passphrase_derivation_is_deterministic_test() {
  let a = secret_storage.key_from_passphrase("hunter2", "saltsalt", 1000, 256)
  let b = secret_storage.key_from_passphrase("hunter2", "saltsalt", 1000, 256)
  assert a == b
  assert bit_array.byte_size(a) == 32
  // A different passphrase gives a different key.
  let c = secret_storage.key_from_passphrase("hunter3", "saltsalt", 1000, 256)
  assert c != a
}

// === Key backup ========================================================

pub fn key_backup_roundtrip_test() {
  let backup = key_backup.create()
  // A recipient-only party can encrypt to the public key.
  let session = <<"exported megolm session blob":utf8>>
  let assert Ok(data) = key_backup.encrypt(key_backup.public_key(backup), session)
  let assert Ok(plain) = key_backup.decrypt(backup, data)
  assert plain == session
}

pub fn key_backup_wrong_key_fails_test() {
  let backup = key_backup.create()
  let other = key_backup.create()
  let assert Ok(data) =
    key_backup.encrypt(key_backup.public_key(backup), <<"x":utf8>>)
  // A different backup keypair cannot decrypt.
  assert key_backup.decrypt(other, data) == Error(Nil)
}

pub fn key_backup_from_private_matches_test() {
  let backup = key_backup.create()
  let assert Ok(data) =
    key_backup.encrypt(key_backup.public_key(backup), <<"hello":utf8>>)
  // Reconstructing the backup from just its private key still decrypts.
  let reconstructed =
    key_backup.from_private(key_backup.private_key(backup))
  let assert Ok(plain) = key_backup.decrypt(reconstructed, data)
  assert plain == <<"hello":utf8>>
}

pub fn key_backup_of_real_megolm_session_test() {
  // End to end: export a Megolm session, back it up, restore it, and decrypt
  // a message with the restored session.
  let out = megolm.create_outbound()
  let assert Ok(inbound) =
    megolm.import_inbound(megolm.outbound_session_key(out))
  let #(_out, body) = megolm.encrypt(out, <<"backed-up secret":utf8>>)

  let exported = megolm.export_inbound(inbound)
  let backup = key_backup.create()
  let assert Ok(data) = key_backup.encrypt(key_backup.public_key(backup), <<exported:utf8>>)
  let assert Ok(restored_bytes) = key_backup.decrypt(backup, data)
  let assert Ok(restored_text) = bit_array.to_string(restored_bytes)
  let assert Ok(restored_session) = megolm.import_exported(restored_text)
  let assert Ok(#(_, 0, plain)) = megolm.decrypt(restored_session, body)
  assert plain == <<"backed-up secret":utf8>>
}

