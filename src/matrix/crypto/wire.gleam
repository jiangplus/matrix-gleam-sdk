//// The byte-level encoding shared by the Olm and Megolm message formats:
//// protobuf-style varints and tagged key/value fields. Kept in one place so
//// both ratchets agree on it to the byte.
////
//// Varints here are little-endian base-128 (LSB-first), exactly as the Olm
//// and Megolm specs describe — the same wire encoding as Protocol Buffers.

import gleam/bit_array

// --- Varint ------------------------------------------------------------

/// Encode a non-negative integer as a base-128 varint.
pub fn varint(value: Int) -> BitArray {
  case value < 0x80 {
    True -> <<value>>
    False -> {
      let low = value % 0x80 + 0x80
      <<low, varint(value / 0x80):bits>>
    }
  }
}

/// Decode a varint from the front of `input`, returning the value and the
/// remaining bytes.
pub fn take_varint(input: BitArray) -> Result(#(Int, BitArray), Nil) {
  decode_varint(input, 0, 0)
}

fn decode_varint(
  input: BitArray,
  acc: Int,
  shift: Int,
) -> Result(#(Int, BitArray), Nil) {
  case input {
    <<byte, rest:bits>> if byte >= 0x80 ->
      decode_varint(rest, acc + { byte - 0x80 } * pow128(shift), shift + 1)
    <<byte, rest:bits>> -> Ok(#(acc + byte * pow128(shift), rest))
    _ -> Error(Nil)
  }
}

fn pow128(n: Int) -> Int {
  case n {
    0 -> 1
    _ -> 0x80 * pow128(n - 1)
  }
}

// --- Tagged fields -----------------------------------------------------

/// A tagged integer field: the tag varint followed by the value varint.
pub fn int_field(tag: Int, value: Int) -> BitArray {
  <<varint(tag):bits, varint(value):bits>>
}

/// A tagged string/bytes field: the tag varint, the length varint, then the
/// bytes themselves.
pub fn bytes_field(tag: Int, value: BitArray) -> BitArray {
  <<
    varint(tag):bits,
    varint(bit_array.byte_size(value)):bits,
    value:bits,
  >>
}

/// Read a length-prefixed byte string (length varint + that many bytes).
pub fn take_bytes(input: BitArray) -> Result(#(BitArray, BitArray), Nil) {
  case take_varint(input) {
    Ok(#(length, rest)) -> bit_array.slice(rest, 0, length) |> with_remainder(rest, length)
    Error(_) -> Error(Nil)
  }
}

fn with_remainder(
  sliced: Result(BitArray, Nil),
  source: BitArray,
  length: Int,
) -> Result(#(BitArray, BitArray), Nil) {
  case sliced {
    Ok(value) -> {
      let total = bit_array.byte_size(source)
      case bit_array.slice(source, length, total - length) {
        Ok(rest) -> Ok(#(value, rest))
        Error(_) -> Error(Nil)
      }
    }
    Error(_) -> Error(Nil)
  }
}
