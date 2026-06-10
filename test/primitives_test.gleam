import gleam/bit_array
import matrix/crypto/primitives.{JsonArray, JsonInt, JsonObject, JsonString} as p
import matrix/crypto/wire

pub fn base64_roundtrip_test() {
  let data = <<1, 2, 3, 4, 5, 255, 0, 128>>
  let encoded = p.encode_base64(data)
  assert p.decode_base64(encoded) == Ok(data)
}

pub fn ecdh_agrees_test() {
  let #(a_priv, a_pk) = p.x25519_generate()
  let #(b_priv, b_pk) = p.x25519_generate()
  assert p.x25519_ecdh(a_priv, b_pk) == p.x25519_ecdh(b_priv, a_pk)
}

pub fn x25519_public_derivation_test() {
  let #(priv, pk) = p.x25519_generate()
  assert p.x25519_public(priv) == pk
}

pub fn ed25519_sign_verify_test() {
  let #(priv, pk) = p.ed25519_generate()
  let msg = <<"the five boxing wizards":utf8>>
  let sig = p.ed25519_sign(priv, pk, msg)
  assert p.ed25519_verify(pk, msg, sig)
  assert !p.ed25519_verify(pk, <<"tampered":utf8>>, sig)
}

pub fn aes_roundtrip_test() {
  let key = p.random_bytes(32)
  let iv = p.random_bytes(16)
  let pt = <<"secret message that is longer than one block":utf8>>
  let ct = p.aes_cbc_encrypt(key, iv, pt)
  assert p.aes_cbc_decrypt(key, iv, ct) == Ok(pt)
}

pub fn hkdf_known_length_test() {
  let okm = p.hkdf_sha256(<<>>, <<"ikm":utf8>>, <<"OLM_ROOT":utf8>>, 64)
  assert bit_array.byte_size(okm) == 64
}

pub fn varint_roundtrip_test() {
  check_varint(0)
  check_varint(1)
  check_varint(127)
  check_varint(128)
  check_varint(300)
  check_varint(16_384)
  check_varint(2_000_000)
}

fn check_varint(n: Int) {
  let encoded = wire.varint(n)
  assert wire.take_varint(encoded) == Ok(#(n, <<>>))
}

pub fn canonical_json_sorts_keys_test() {
  let value =
    JsonObject([
      #("b", JsonInt(2)),
      #("a", JsonString("x")),
      #("c", JsonArray([JsonInt(1), JsonInt(3)])),
    ])
  assert p.canonical_json(value) == "{\"a\":\"x\",\"b\":2,\"c\":[1,3]}"
}
