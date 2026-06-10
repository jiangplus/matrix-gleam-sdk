//// Known-answer tests: the primitives are checked against published RFC/NIST
//// constants, not just against themselves. These catch encoding/plumbing bugs
//// that round-trip tests would miss.

import gleam/bit_array
import gleam/string
import matrix/crypto/primitives.{JsonArray, JsonInt, JsonObject, JsonString} as p

fn hex(s: String) -> BitArray {
  let assert Ok(bytes) = bit_array.base16_decode(string.uppercase(s))
  bytes
}

// --- SHA-256 -----------------------------------------------------------

pub fn sha256_abc_test() {
  // FIPS 180-4 example: SHA-256("abc").
  assert p.sha256(<<"abc":utf8>>)
    == hex("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
}

pub fn sha256_empty_test() {
  assert p.sha256(<<>>)
    == hex("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")
}

// --- HMAC-SHA-256 (RFC 4231) -------------------------------------------

pub fn hmac_rfc4231_test() {
  // RFC 4231 Test Case 2.
  assert p.hmac_sha256(<<"Jefe":utf8>>, <<"what do ya want for nothing?":utf8>>)
    == hex("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843")
}

// --- HKDF-SHA-256 (RFC 5869) -------------------------------------------

pub fn hkdf_rfc5869_test() {
  // RFC 5869 Test Case 1.
  let ikm = hex("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b")
  let salt = hex("000102030405060708090a0b0c")
  let info = hex("f0f1f2f3f4f5f6f7f8f9")
  assert p.hkdf_sha256(salt, ikm, info, 42)
    == hex(
      "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf"
      <> "34007208d5b887185865",
    )
}

// --- PBKDF2-HMAC-SHA-512 -----------------------------------------------

pub fn pbkdf2_sha512_kat_test() {
  // password="password", salt="salt", 1 iteration, 32 bytes.
  assert p.pbkdf2_sha512("password", <<"salt":utf8>>, 1, 32)
    == hex("867f70cf1ade02cff3752599a3a53dc4af34c7a669815ae5d513554e1c8cf252")
}

// --- Base64 (unpadded) -------------------------------------------------

pub fn base64_known_test() {
  // Matrix uses unpadded base64.
  assert p.encode_base64(<<"hello":utf8>>) == "aGVsbG8"
  assert p.encode_base64(<<>>) == ""
  assert p.encode_base64(<<0, 0, 0>>) == "AAAA"
  let assert Ok(decoded) = p.decode_base64("aGVsbG8")
  assert decoded == <<"hello":utf8>>
}

// --- Base58 (Bitcoin alphabet) -----------------------------------------

pub fn base58_known_values_test() {
  assert p.base58_encode(<<0>>) == "1"
  assert p.base58_encode(<<1>>) == "2"
  assert p.base58_encode(<<57>>) == "z"
  assert p.base58_encode(<<58>>) == "21"
  // Leading zero bytes become leading '1's.
  assert p.base58_encode(<<0, 0, 1>>) == "112"
}

pub fn base58_roundtrip_test() {
  let data = <<0, 0, 137, 1, 42, 255, 7, 200>>
  assert p.base58_decode(p.base58_encode(data)) == Ok(data)
  // Invalid characters (0, O, I, l are not in the alphabet) fail.
  assert p.base58_decode("0OIl") == Error(Nil)
}

// --- AES-256-CTR (self-inverse) ----------------------------------------

pub fn aes_ctr_self_inverse_test() {
  let key = p.random_bytes(32)
  let iv = p.random_bytes(16)
  let plaintext = <<"counter mode is its own inverse":utf8>>
  let ciphertext = p.aes_ctr(key, iv, plaintext)
  assert p.aes_ctr(key, iv, ciphertext) == plaintext
  assert ciphertext != plaintext
}

// --- Canonical JSON (Matrix appendices) --------------------------------

pub fn canonical_json_empty_test() {
  assert p.canonical_json(JsonObject([])) == "{}"
}

pub fn canonical_json_sorts_by_codepoint_test() {
  // Keys sorted by Unicode code point.
  assert p.canonical_json(JsonObject([#("b", JsonInt(2)), #("a", JsonInt(1))]))
    == "{\"a\":1,\"b\":2}"
}

pub fn canonical_json_no_whitespace_test() {
  let value =
    JsonObject([
      #("one", JsonInt(1)),
      #("two", JsonString("Two")),
    ])
  assert p.canonical_json(value) == "{\"one\":1,\"two\":\"Two\"}"
}

pub fn canonical_json_escaping_test() {
  assert p.canonical_json(JsonString("a\"b")) == "\"a\\\"b\""
  assert p.canonical_json(JsonString("line\nbreak")) == "\"line\\nbreak\""
  assert p.canonical_json(JsonString("back\\slash")) == "\"back\\\\slash\""
}

pub fn canonical_json_control_chars_test() {
  // All C0 control characters must be escaped (JSON requirement).
  assert p.canonical_json(JsonString("\u{0008}")) == "\"\\b\""
  assert p.canonical_json(JsonString("\u{000C}")) == "\"\\f\""
  assert p.canonical_json(JsonString("\u{0000}")) == "\"\\u0000\""
  assert p.canonical_json(JsonString("\u{001F}")) == "\"\\u001f\""
  // Non-ASCII passes through as raw UTF-8 (the shortest encoding).
  assert p.canonical_json(JsonString("é日")) == "\"é日\""
}

pub fn canonical_json_nested_test() {
  let value =
    JsonObject([
      #("list", JsonArray([JsonInt(3), JsonInt(1), JsonInt(2)])),
      #("nested", JsonObject([#("z", JsonInt(1)), #("a", JsonInt(2))])),
    ])
  // Array order preserved; object keys sorted; nested sorted too.
  assert p.canonical_json(value)
    == "{\"list\":[3,1,2],\"nested\":{\"a\":2,\"z\":1}}"
}
