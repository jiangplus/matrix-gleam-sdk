//// SAS (Short Authentication String) device verification — the
//// `m.key.verification.sas.v1` method. Two devices each generate an
//// ephemeral Curve25519 key, exchange them, and derive a shared secret; from
//// that secret they compute a short code shown to both users as **emoji** or
//// **decimal**. If the codes match, the channel is free of a man-in-the-middle,
//// and each device MAC-signs the other's keys to record the trust.
////
//// This module provides the cryptographic core (the SAS derivation and the
//// MACs); driving the `m.key.verification.*` to-device message exchange is
//// left to the application. Byte-compatible with libolm's `SAS`.

import gleam/int
import gleam/list
import gleam/order
import gleam/result
import gleam/string
import matrix/crypto/olm.{type KeyPair, KeyPair}
import matrix/crypto/primitives as p

const sas_info_prefix = "MATRIX_KEY_VERIFICATION_SAS|"

const mac_info_prefix = "MATRIX_KEY_VERIFICATION_MAC"

/// One side of the verification: who they are and the SAS public key they
/// sent in their `m.key.verification.key` message (base64).
pub type Party {
  Party(user_id: String, device_id: String, sas_key: String)
}

/// An ephemeral SAS keypair for one verification.
pub type Sas {
  Sas(keypair: KeyPair)
}

/// Generate a fresh ephemeral SAS keypair.
pub fn generate() -> Sas {
  let #(private, public) = p.x25519_generate()
  Sas(KeyPair(private, public))
}

/// Our SAS public key (base64) to put in `m.key.verification.key`.
pub fn public_key(sas: Sas) -> String {
  p.encode_base64(sas.keypair.public)
}

/// The Diffie-Hellman shared secret with the other device's SAS public key.
/// Feed it to `decimal`, `emoji`, and `calculate_mac`.
pub fn shared_secret(sas: Sas, their_public: String) -> Result(BitArray, Nil) {
  use their <- result.map(p.decode_base64(their_public))
  p.x25519_ecdh(sas.keypair.private, their)
}

// --- SAS code derivation -----------------------------------------------

/// The HKDF info string for `curve25519-hkdf-sha256`. `started` is the device
/// that sent `m.key.verification.start`; `accepted` sent
/// `m.key.verification.accept`.
pub fn sas_info(
  started: Party,
  accepted: Party,
  transaction_id: String,
) -> String {
  sas_info_prefix
  <> started.user_id
  <> "|"
  <> started.device_id
  <> "|"
  <> started.sas_key
  <> "|"
  <> accepted.user_id
  <> "|"
  <> accepted.device_id
  <> "|"
  <> accepted.sas_key
  <> "|"
  <> transaction_id
}

/// The three decimal numbers (each 1000–9191) shown to the user.
pub fn decimal(shared: BitArray, info: String) -> #(Int, Int, Int) {
  let assert <<b0, b1, b2, b3, b4, _:bits>> = sas_bytes(shared, info, 5)
  let first = bor(shl(b0, 5), shr(b1, 3)) + 1000
  let second =
    bor(bor(shl(band(b1, 0x7), 10), shl(b2, 2)), shr(b3, 6)) + 1000
  let third = bor(shl(band(b3, 0x3F), 7), shr(b4, 1)) + 1000
  #(first, second, third)
}

/// The seven emoji indices (each 0–63) shown to the user. Map them through
/// `emoji_name` / `emoji_char`.
pub fn emoji(shared: BitArray, info: String) -> List(Int) {
  let assert <<b0, b1, b2, b3, b4, b5, _:bits>> = sas_bytes(shared, info, 6)
  [
    shr(b0, 2),
    bor(shl(band(b0, 0x3), 4), shr(b1, 4)),
    bor(shl(band(b1, 0xF), 2), shr(b2, 6)),
    band(b2, 0x3F),
    shr(b3, 2),
    bor(shl(band(b3, 0x3), 4), shr(b4, 4)),
    bor(shl(band(b4, 0xF), 2), shr(b5, 6)),
  ]
}

fn sas_bytes(shared: BitArray, info: String, length: Int) -> BitArray {
  // No salt (HMAC zero-pads the key, so empty == 32 zeros).
  p.hkdf_sha256(<<>>, shared, <<info:utf8>>, length)
}

// --- MAC ---------------------------------------------------------------

/// The HKDF info string for a MAC. `maced` is the user/device whose key is
/// being signed; `other` is the recipient. `key_id` is the full ID being
/// MAC-ed (e.g. `"ed25519:DEVICEID"`), or `"KEY_IDS"` for the key list.
pub fn mac_info(
  maced_user: String,
  maced_device: String,
  other_user: String,
  other_device: String,
  transaction_id: String,
  key_id: String,
) -> String {
  mac_info_prefix
  <> maced_user
  <> maced_device
  <> other_user
  <> other_device
  <> transaction_id
  <> key_id
}

/// Compute a MAC over `value` (the `hkdf-hmac-sha256.v2` method: correct
/// unpadded base64). `value` is the key's base64 form, or the sorted
/// comma-separated key-id list when MAC-ing `KEY_IDS`.
pub fn calculate_mac(shared: BitArray, info: String, value: String) -> String {
  let mac_key = p.hkdf_sha256(<<>>, shared, <<info:utf8>>, 32)
  p.encode_base64(p.hmac_sha256(mac_key, <<value:utf8>>))
}

/// The canonical `KEY_IDS` value: the key IDs sorted lexicographically and
/// comma-joined with no whitespace, e.g. `"ed25519:AAA,ed25519:DEVICEID"`.
pub fn key_ids_value(key_ids: List(String)) -> String {
  key_ids |> list.sort(string_compare) |> join_comma
}

// --- Commitment --------------------------------------------------------

/// The hash commitment sent in `m.key.verification.accept`:
/// base64(SHA-256(their_sas_public_key ∥ canonical_json(start_content))).
pub fn commitment(their_sas_public: String, start_canonical: String) -> String {
  p.encode_base64(p.sha256(<<their_sas_public:utf8, start_canonical:utf8>>))
}

// --- Bit helpers -------------------------------------------------------

fn shl(value: Int, by: Int) -> Int {
  int.bitwise_shift_left(value, by)
}

fn shr(value: Int, by: Int) -> Int {
  int.bitwise_shift_right(value, by)
}

fn bor(a: Int, b: Int) -> Int {
  int.bitwise_or(a, b)
}

fn band(a: Int, b: Int) -> Int {
  int.bitwise_and(a, b)
}

fn string_compare(a: String, b: String) -> order.Order {
  string.compare(a, b)
}

fn join_comma(items: List(String)) -> String {
  string.join(items, ",")
}

// --- Emoji table -------------------------------------------------------

/// The canonical SAS emoji for an index (0–63); empty string if out of range.
pub fn emoji_char(index: Int) -> String {
  case lookup(emoji_table(), index) {
    Ok(#(char, _name)) -> char
    Error(_) -> ""
  }
}

/// The canonical SAS emoji name for an index (0–63).
pub fn emoji_name(index: Int) -> String {
  case lookup(emoji_table(), index) {
    Ok(#(_char, name)) -> name
    Error(_) -> ""
  }
}

fn lookup(table: List(a), index: Int) -> Result(a, Nil) {
  case index < 0 {
    True -> Error(Nil)
    False -> drop_at(table, index)
  }
}

fn drop_at(items: List(a), n: Int) -> Result(a, Nil) {
  case items, n {
    [first, ..], 0 -> Ok(first)
    [_, ..rest], _ -> drop_at(rest, n - 1)
    [], _ -> Error(Nil)
  }
}

/// The 64-entry SAS emoji table, `#(emoji, name)`, in index order.
pub fn emoji_table() -> List(#(String, String)) {
  [
    #("🐶", "Dog"), #("🐱", "Cat"), #("🦁", "Lion"), #("🐎", "Horse"),
    #("🦄", "Unicorn"), #("🐷", "Pig"), #("🐘", "Elephant"), #("🐰", "Rabbit"),
    #("🐼", "Panda"), #("🐓", "Rooster"), #("🐧", "Penguin"), #("🐢", "Turtle"),
    #("🐟", "Fish"), #("🐙", "Octopus"), #("🦋", "Butterfly"), #("🌷", "Flower"),
    #("🌳", "Tree"), #("🌵", "Cactus"), #("🍄", "Mushroom"), #("🌏", "Globe"),
    #("🌙", "Moon"), #("☁️", "Cloud"), #("🔥", "Fire"), #("🍌", "Banana"),
    #("🍎", "Apple"), #("🍓", "Strawberry"), #("🌽", "Corn"), #("🍕", "Pizza"),
    #("🎂", "Cake"), #("❤️", "Heart"), #("🙂", "Smiley"), #("🤖", "Robot"),
    #("🎩", "Hat"), #("👓", "Glasses"), #("🔧", "Spanner"), #("🎅", "Santa"),
    #("👍", "Thumbs Up"), #("☂️", "Umbrella"), #("⌛", "Hourglass"),
    #("⏰", "Clock"), #("🎁", "Gift"), #("💡", "Light Bulb"), #("📕", "Book"),
    #("✏️", "Pencil"), #("📎", "Paperclip"), #("✂️", "Scissors"),
    #("🔒", "Lock"), #("🔑", "Key"), #("🔨", "Hammer"), #("☎️", "Telephone"),
    #("🏁", "Flag"), #("🚂", "Train"), #("🚲", "Bicycle"), #("✈️", "Aeroplane"),
    #("🚀", "Rocket"), #("🏆", "Trophy"), #("⚽", "Ball"), #("🎸", "Guitar"),
    #("🎺", "Trumpet"), #("🔔", "Bell"), #("⚓", "Anchor"), #("🎧", "Headphones"),
    #("📁", "Folder"), #("📌", "Pin"),
  ]
}
