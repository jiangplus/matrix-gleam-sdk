//// Thin Gleam bindings over the runtime's crypto (`node:crypto`), plus the
//// encoding helpers Matrix needs: unpadded base64 and canonical JSON.
////
//// All binary data is a `BitArray`. Keys are raw bytes — Curve25519 and
//// Ed25519 keys are 32 bytes — and stay that way; the FFI rebuilds native
//// key objects per call so nothing opaque leaks into the rest of the SDK.

import gleam/bit_array
import gleam/int
import gleam/json as gjson
import gleam/list
import gleam/string

/// 32 zero bytes — the "no salt" value for the HKDF derivations the Matrix
/// crypto algorithms specify. (HMAC zero-pads the key, so this is equivalent
/// to an empty salt.)
pub const zero_salt = <<
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0,
>>

// --- Hashing & derivation ----------------------------------------------

@external(javascript, "../../crypto_ffi.mjs", "sha256")
pub fn sha256(data: BitArray) -> BitArray

@external(javascript, "../../crypto_ffi.mjs", "hmacSha256")
pub fn hmac_sha256(key: BitArray, data: BitArray) -> BitArray

/// HKDF-SHA-256 (RFC 5869). `length` is the output size in bytes.
@external(javascript, "../../crypto_ffi.mjs", "hkdfSha256")
pub fn hkdf_sha256(
  salt: BitArray,
  ikm: BitArray,
  info: BitArray,
  length: Int,
) -> BitArray

// --- AES-256-CBC, PKCS#7 -----------------------------------------------

@external(javascript, "../../crypto_ffi.mjs", "aesCbcEncrypt")
pub fn aes_cbc_encrypt(
  key: BitArray,
  iv: BitArray,
  plaintext: BitArray,
) -> BitArray

/// Fails on bad padding or a wrong key.
@external(javascript, "../../crypto_ffi.mjs", "aesCbcDecrypt")
pub fn aes_cbc_decrypt(
  key: BitArray,
  iv: BitArray,
  ciphertext: BitArray,
) -> Result(BitArray, Nil)

// --- AES-256-CTR -------------------------------------------------------
// CTR is its own inverse, so this both encrypts and decrypts.

@external(javascript, "../../crypto_ffi.mjs", "aesCtr")
pub fn aes_ctr(key: BitArray, iv: BitArray, data: BitArray) -> BitArray

// --- PBKDF2 & base58 ---------------------------------------------------

/// PBKDF2-HMAC-SHA512, used to derive a secret-storage key from a passphrase.
@external(javascript, "../../crypto_ffi.mjs", "pbkdf2Sha512")
pub fn pbkdf2_sha512(
  passphrase: String,
  salt: BitArray,
  iterations: Int,
  length: Int,
) -> BitArray

/// Base58 (Bitcoin alphabet), for the recovery-key representation.
@external(javascript, "../../crypto_ffi.mjs", "base58Encode")
pub fn base58_encode(data: BitArray) -> String

@external(javascript, "../../crypto_ffi.mjs", "base58Decode")
pub fn base58_decode(text: String) -> Result(BitArray, Nil)

// --- Randomness --------------------------------------------------------

@external(javascript, "../../crypto_ffi.mjs", "randomBytes")
pub fn random_bytes(count: Int) -> BitArray

// --- Curve25519 (ECDH) -------------------------------------------------

/// Generate a Curve25519 keypair, returned as `#(private, public)` raw bytes.
@external(javascript, "../../crypto_ffi.mjs", "x25519Generate")
pub fn x25519_generate() -> #(BitArray, BitArray)

/// The public key matching a stored Curve25519 private key.
@external(javascript, "../../crypto_ffi.mjs", "x25519Public")
pub fn x25519_public(private_key: BitArray) -> BitArray

/// Curve25519 Diffie-Hellman: the shared secret from our private key and
/// their public key.
@external(javascript, "../../crypto_ffi.mjs", "x25519Ecdh")
pub fn x25519_ecdh(private_key: BitArray, public_key: BitArray) -> BitArray

// --- Ed25519 (signatures) ----------------------------------------------

/// Generate an Ed25519 keypair, returned as `#(private, public)` raw bytes.
@external(javascript, "../../crypto_ffi.mjs", "ed25519Generate")
pub fn ed25519_generate() -> #(BitArray, BitArray)

@external(javascript, "../../crypto_ffi.mjs", "ed25519Sign")
pub fn ed25519_sign(
  private_key: BitArray,
  public_key: BitArray,
  message: BitArray,
) -> BitArray

@external(javascript, "../../crypto_ffi.mjs", "ed25519Verify")
pub fn ed25519_verify(
  public_key: BitArray,
  message: BitArray,
  signature: BitArray,
) -> Bool

// --- Base64 ------------------------------------------------------------
// Matrix encodes all keys and signatures with *unpadded* base64.

pub fn encode_base64(data: BitArray) -> String {
  bit_array.base64_encode(data, False)
}

/// Decode unpadded (or padded) base64. Re-pads first since the stdlib
/// decoder wants the `=` padding that Matrix omits.
pub fn decode_base64(text: String) -> Result(BitArray, Nil) {
  let padding = case string.length(text) % 4 {
    2 -> "=="
    3 -> "="
    _ -> ""
  }
  bit_array.base64_decode(text <> padding)
}

// --- Canonical JSON ----------------------------------------------------

/// Render a JSON value as Matrix [Canonical JSON]: object keys sorted by
/// Unicode code point, no insignificant whitespace. This is the exact byte
/// string that signatures are computed over.
///
/// [Canonical JSON]: https://spec.matrix.org/latest/appendices/#canonical-json
pub fn canonical_json(value: Json) -> String {
  case value {
    JsonNull -> "null"
    JsonBool(True) -> "true"
    JsonBool(False) -> "false"
    JsonInt(i) -> int.to_string(i)
    JsonString(s) -> encode_string(s)
    JsonArray(items) ->
      "[" <> string.join(list.map(items, canonical_json), ",") <> "]"
    JsonObject(entries) -> {
      let sorted =
        list.sort(entries, fn(a, b) { string.compare(a.0, b.0) })
      let rendered =
        list.map(sorted, fn(entry) {
          encode_string(entry.0) <> ":" <> canonical_json(entry.1)
        })
      "{" <> string.join(rendered, ",") <> "}"
    }
  }
}

/// A minimal JSON value, just enough to build the objects Matrix asks us to
/// sign (device keys, one-time keys). Use `canonical_json` to serialise.
pub type Json {
  JsonNull
  JsonBool(Bool)
  JsonInt(Int)
  JsonString(String)
  JsonArray(List(Json))
  JsonObject(List(#(String, Json)))
}

/// Convert a canonical-JSON value into a `gleam/json` value for use as an
/// HTTP request body.
pub fn to_gleam_json(value: Json) -> gjson.Json {
  case value {
    JsonNull -> gjson.null()
    JsonBool(b) -> gjson.bool(b)
    JsonInt(i) -> gjson.int(i)
    JsonString(s) -> gjson.string(s)
    JsonArray(items) -> gjson.preprocessed_array(list.map(items, to_gleam_json))
    JsonObject(entries) ->
      gjson.object(list.map(entries, fn(e) { #(e.0, to_gleam_json(e.1)) }))
  }
}

fn encode_string(s: String) -> String {
  "\"" <> escape(s) <> "\""
}

/// Escape a string for JSON, including all C0 control characters as the spec
/// requires. Non-ASCII characters are left as raw UTF-8 (the shortest
/// encoding), which is what canonical JSON wants.
fn escape(s: String) -> String {
  string.to_utf_codepoints(s)
  |> list.map(escape_codepoint)
  |> string.concat
}

fn escape_codepoint(cp: UtfCodepoint) -> String {
  case string.utf_codepoint_to_int(cp) {
    0x22 -> "\\\""
    0x5C -> "\\\\"
    0x08 -> "\\b"
    0x09 -> "\\t"
    0x0A -> "\\n"
    0x0C -> "\\f"
    0x0D -> "\\r"
    code if code < 0x20 -> "\\u00" <> two_hex(code)
    _ -> string.from_utf_codepoints([cp])
  }
}

fn two_hex(code: Int) -> String {
  let hex = string.lowercase(int.to_base16(code))
  case string.length(hex) {
    1 -> "0" <> hex
    _ -> hex
  }
}
