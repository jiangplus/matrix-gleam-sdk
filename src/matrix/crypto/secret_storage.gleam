//// Secret Storage (SSSS) — `m.secret_storage.v1.aes-hmac-sha2`. The place
//// where a user's most sensitive secrets (the cross-signing private keys and
//// the key-backup recovery key) live, encrypted in account data and unlocked
//// by a passphrase or a recovery key.
////
//// Encryption is AES-CTR-256 with an HMAC-SHA-256 tag; the per-secret keys
//// come from HKDF over the storage key. The storage key itself is either
//// derived from a passphrase (PBKDF2-SHA-512) or carried directly as a
//// base58 "recovery key".

import gleam/int
import gleam/list
import gleam/result
import gleam/string
import matrix/crypto/primitives as p

const zero_salt = <<
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0,
>>

/// An SSSS-encrypted blob, as stored in account data.
pub type Encrypted {
  Encrypted(iv: String, ciphertext: String, mac: String)
}

// --- Deriving the storage key ------------------------------------------

/// Derive a storage key from a passphrase (`m.pbkdf2`): PBKDF2-HMAC-SHA-512.
/// `bits` is usually 256.
pub fn key_from_passphrase(
  passphrase: String,
  salt: String,
  iterations: Int,
  bits: Int,
) -> BitArray {
  p.pbkdf2_sha512(passphrase, <<salt:utf8>>, iterations, bits / 8)
}

// --- Recovery-key representation ---------------------------------------

/// Encode a 32-byte storage key as a base58 recovery key (the
/// `0x8B 0x01 ∥ key ∥ parity` representation, grouped into blocks of four).
pub fn encode_recovery_key(key: BitArray) -> String {
  let body = <<0x8B, 0x01, key:bits>>
  let parity = xor_all(body, 0)
  group(p.base58_encode(<<body:bits, parity>>))
}

/// Decode a base58 recovery key back to the 32-byte storage key, verifying
/// the header and parity byte. Whitespace is ignored.
pub fn decode_recovery_key(text: String) -> Result(BitArray, Nil) {
  use raw <- result.try(p.base58_decode(strip_spaces(text)))
  case raw {
    <<0x8B, 0x01, key:bytes-32, parity>> -> {
      let expected = xor_all(<<0x8B, 0x01, key:bits>>, 0)
      case expected == parity {
        True -> Ok(key)
        False -> Error(Nil)
      }
    }
    _ -> Error(Nil)
  }
}

// --- Encrypt / decrypt a secret ----------------------------------------

/// Encrypt a secret under the storage key. `name` is the secret's event type
/// (e.g. `m.cross_signing.master`), bound into the key derivation.
pub fn encrypt(
  storage_key: BitArray,
  name: String,
  plaintext: BitArray,
) -> Encrypted {
  let #(aes_key, mac_key) = derive_keys(storage_key, name)
  let iv = ctr_iv()
  let ciphertext = p.aes_ctr(aes_key, iv, plaintext)
  let mac = p.hmac_sha256(mac_key, ciphertext)
  Encrypted(
    iv: p.encode_base64(iv),
    ciphertext: p.encode_base64(ciphertext),
    mac: p.encode_base64(mac),
  )
}

/// Decrypt a secret, checking the MAC. Fails on a wrong key or a tampered
/// blob.
pub fn decrypt(
  storage_key: BitArray,
  name: String,
  encrypted: Encrypted,
) -> Result(BitArray, Nil) {
  let #(aes_key, mac_key) = derive_keys(storage_key, name)
  use iv <- result.try(p.decode_base64(encrypted.iv))
  use ciphertext <- result.try(p.decode_base64(encrypted.ciphertext))
  use expected_mac <- result.try(p.decode_base64(encrypted.mac))
  case p.hmac_sha256(mac_key, ciphertext) == expected_mac {
    True -> Ok(p.aes_ctr(aes_key, iv, ciphertext))
    False -> Error(Nil)
  }
}

/// Verify a storage key against an `m.secret_storage.key.*` description by
/// re-encrypting 32 zero bytes (empty secret name) and comparing the MAC.
/// This is how a passphrase or recovery key is checked before use.
pub fn check_key(storage_key: BitArray, iv: String, mac: String) -> Bool {
  let #(_aes_key, mac_key) = derive_keys(storage_key, "")
  case p.decode_base64(iv), p.decode_base64(mac) {
    Ok(iv_bytes), Ok(expected) -> {
      let #(aes_key, _) = derive_keys(storage_key, "")
      let zeros = <<0:size(256)>>
      let ciphertext = p.aes_ctr(aes_key, iv_bytes, zeros)
      p.hmac_sha256(mac_key, ciphertext) == expected
    }
    _, _ -> False
  }
}

fn derive_keys(storage_key: BitArray, name: String) -> #(BitArray, BitArray) {
  let okm = p.hkdf_sha256(zero_salt, storage_key, <<name:utf8>>, 64)
  let assert <<aes_key:bytes-32, mac_key:bytes-32>> = okm
  #(aes_key, mac_key)
}

/// A 16-byte AES-CTR IV with bit 63 cleared (the `iv[8] &= 0x7f`
/// convention used by every implementation, to avoid counter-overflow
/// differences).
fn ctr_iv() -> BitArray {
  let assert <<head:bytes-8, b8, tail:bytes-7>> = p.random_bytes(16)
  let cleared = int.bitwise_and(b8, 0x7F)
  <<head:bits, cleared, tail:bits>>
}

// --- helpers -----------------------------------------------------------

fn xor_all(data: BitArray, acc: Int) -> Int {
  case data {
    <<byte, rest:bits>> -> xor_all(rest, int.bitwise_exclusive_or(acc, byte))
    _ -> acc
  }
}

/// Insert a space after every fourth character.
fn group(text: String) -> String {
  string.to_graphemes(text)
  |> list.index_fold("", fn(acc, char, i) {
    case i > 0 && i % 4 == 0 {
      True -> acc <> " " <> char
      False -> acc <> char
    }
  })
}

fn strip_spaces(text: String) -> String {
  string.replace(text, " ", "")
}
