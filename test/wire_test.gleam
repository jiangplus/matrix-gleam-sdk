//// The protobuf-style varint / tagged-field encoding shared by Olm and
//// Megolm. Byte-exactness here is what makes the ratchets interoperable.

import gleam/list
import matrix/crypto/wire

pub fn varint_single_byte_test() {
  // Values below 0x80 encode as one byte equal to the value.
  assert wire.varint(0) == <<0>>
  assert wire.varint(1) == <<1>>
  assert wire.varint(127) == <<127>>
}

pub fn varint_multi_byte_test() {
  // 128 = 0x80 -> [0x80, 0x01] (low 7 bits first, high bit as continuation).
  assert wire.varint(128) == <<0x80, 0x01>>
  assert wire.varint(300) == <<0xAC, 0x02>>
  assert wire.varint(16_384) == <<0x80, 0x80, 0x01>>
}

pub fn varint_roundtrip_many_test() {
  list.each(
    [0, 1, 127, 128, 255, 256, 300, 16_383, 16_384, 2_097_151, 1_000_000_000],
    fn(n) { assert wire.take_varint(wire.varint(n)) == Ok(#(n, <<>>)) },
  )
}

pub fn take_varint_leaves_remainder_test() {
  // A varint followed by trailing bytes returns the value and the rest.
  let encoded = <<wire.varint(300):bits, 0xDE, 0xAD>>
  assert wire.take_varint(encoded) == Ok(#(300, <<0xDE, 0xAD>>))
}

pub fn take_varint_empty_fails_test() {
  assert wire.take_varint(<<>>) == Error(Nil)
}

pub fn bytes_field_roundtrip_test() {
  let value = <<"the quick brown fox":utf8>>
  let encoded = wire.bytes_field(0x22, value)
  // tag varint, then a length-prefixed string -> drop the tag, read the bytes.
  let assert Ok(#(_tag, rest)) = wire.take_varint(encoded)
  assert wire.take_bytes(rest) == Ok(#(value, <<>>))
}

pub fn take_bytes_truncated_fails_test() {
  // A length prefix of 10 but only 3 bytes present must fail, not over-read.
  assert wire.take_bytes(<<10, 1, 2, 3>>) == Error(Nil)
}

pub fn int_field_test() {
  // tag 0x10, value 5 -> tag varint then value varint.
  let encoded = wire.int_field(0x10, 5)
  let assert Ok(#(tag, rest)) = wire.take_varint(encoded)
  assert tag == 0x10
  assert wire.take_varint(rest) == Ok(#(5, <<>>))
}

pub fn empty_bytes_field_test() {
  let encoded = wire.bytes_field(0x0A, <<>>)
  let assert Ok(#(_tag, rest)) = wire.take_varint(encoded)
  assert wire.take_bytes(rest) == Ok(#(<<>>, <<>>))
}
