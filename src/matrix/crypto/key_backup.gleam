//// Server-side key backup — `m.megolm_backup.v1.curve25519-aes-sha2`. An
//// encrypted, server-stored copy of your inbound Megolm session keys, so a
//// fresh login can recover history. Each session key is encrypted *to* the
//// backup's Curve25519 public key; only the holder of the private key (the
//// recovery key, kept in secret storage) can decrypt it.
////
//// The scheme is the asymmetric cousin of Olm: an ephemeral ECDH to the
//// backup key, then AES-CBC + a truncated HMAC. Byte-compatible with
//// libolm's `PkEncryption` / `PkDecryption`.

import gleam/bit_array
import gleam/json.{type Json as GJson}
import gleam/result
import matrix/crypto/olm.{type KeyPair, KeyPair}
import matrix/crypto/primitives as p

const zero_salt = <<
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0,
>>

/// A backup keypair. The public key goes in the backup's `auth_data`; the
/// private key is the recovery secret stored in secret storage.
pub type Backup {
  Backup(keypair: KeyPair)
}

/// Create a new backup keypair.
pub fn create() -> Backup {
  let #(private, public) = p.x25519_generate()
  Backup(KeyPair(private, public))
}

/// Reconstruct a backup from its private (recovery) key bytes.
pub fn from_private(private: BitArray) -> Backup {
  Backup(KeyPair(private, p.x25519_public(private)))
}

/// The backup's public key (base64) — the `public_key` of the `auth_data`.
pub fn public_key(backup: Backup) -> String {
  p.encode_base64(backup.keypair.public)
}

/// The backup's private (recovery) key bytes — store this in secret storage.
pub fn private_key(backup: Backup) -> BitArray {
  backup.keypair.private
}

/// The `auth_data` object for `PUT /room_keys/version`.
pub fn auth_data(backup: Backup) -> GJson {
  json.object([#("public_key", json.string(public_key(backup)))])
}

/// The encrypted form of one session key, as stored under `session_data`.
pub type SessionData {
  SessionData(ephemeral: String, ciphertext: String, mac: String)
}

/// Encrypt a session key for backup. `plaintext` is the JSON of the
/// `BackedUpSessionData` (see `backed_up_session`). Anyone can encrypt to the
/// public key; only the private key decrypts.
pub fn encrypt(backup_public: String, plaintext: BitArray) -> Result(SessionData, Nil) {
  use backup_pub <- result.map(p.decode_base64(backup_public))
  let #(ephemeral_priv, ephemeral_pub) = p.x25519_generate()
  let shared = p.x25519_ecdh(ephemeral_priv, backup_pub)
  let #(aes_key, mac_key, iv) = derive_keys(shared)
  let ciphertext = p.aes_cbc_encrypt(aes_key, iv, plaintext)
  // The MAC is over the empty string (a libolm quirk every implementation
  // now follows; see the spec note on this algorithm).
  let mac = truncate(p.hmac_sha256(mac_key, <<>>))
  SessionData(
    ephemeral: p.encode_base64(ephemeral_pub),
    ciphertext: p.encode_base64(ciphertext),
    mac: p.encode_base64(mac),
  )
}

/// Decrypt a backed-up session key with the backup's private key.
pub fn decrypt(backup: Backup, data: SessionData) -> Result(BitArray, Nil) {
  use ephemeral <- result.try(p.decode_base64(data.ephemeral))
  use ciphertext <- result.try(p.decode_base64(data.ciphertext))
  use expected_mac <- result.try(p.decode_base64(data.mac))
  let shared = p.x25519_ecdh(backup.keypair.private, ephemeral)
  let #(aes_key, mac_key, iv) = derive_keys(shared)
  case truncate(p.hmac_sha256(mac_key, <<>>)) == expected_mac {
    True -> p.aes_cbc_decrypt(aes_key, iv, ciphertext)
    False -> Error(Nil)
  }
}

fn derive_keys(shared: BitArray) -> #(BitArray, BitArray, BitArray) {
  let okm = p.hkdf_sha256(zero_salt, shared, <<>>, 80)
  let assert <<aes_key:bytes-32, mac_key:bytes-32, iv:bytes-16>> = okm
  #(aes_key, mac_key, iv)
}

fn truncate(mac: BitArray) -> BitArray {
  let assert Ok(eight) = bit_array.slice(mac, 0, 8)
  eight
}

/// Build the `BackedUpSessionData` JSON that gets encrypted: an exported
/// Megolm session plus its sender keys. `session_key` is the Megolm session
/// export (e.g. from `megolm.export_inbound`).
pub fn backed_up_session(
  sender_curve25519: String,
  sender_ed25519: String,
  session_key: String,
) -> GJson {
  json.object([
    #("algorithm", json.string("m.megolm.v1.aes-sha2")),
    #("sender_key", json.string(sender_curve25519)),
    #("sender_claimed_keys", json.object([
      #("ed25519", json.string(sender_ed25519)),
    ])),
    #("forwarding_curve25519_key_chain", json.preprocessed_array([])),
    #("session_key", json.string(session_key)),
  ])
}

/// Wrap encrypted `session_data` into the `KeyBackupData` object expected by
/// `PUT /room_keys/keys/{roomId}/{sessionId}`.
pub fn key_backup_data(
  first_message_index: Int,
  data: SessionData,
) -> GJson {
  json.object([
    #("first_message_index", json.int(first_message_index)),
    #("forwarded_count", json.int(0)),
    #("is_verified", json.bool(True)),
    #(
      "session_data",
      json.object([
        #("ephemeral", json.string(data.ephemeral)),
        #("ciphertext", json.string(data.ciphertext)),
        #("mac", json.string(data.mac)),
      ]),
    ),
  ])
}
