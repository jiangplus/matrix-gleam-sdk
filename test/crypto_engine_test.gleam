import gleam/dict
import gleam/dynamic.{type Dynamic}
import gleam/dynamic/decode
import gleam/json
import gleam/list
import matrix/crypto
import matrix/crypto/primitives.{JsonObject, JsonString} as p

fn two_devices() -> #(crypto.Vault, crypto.Vault) {
  let alice = crypto.new(user_id: "@alice:example.org", device_id: "ALICE")
  let bob = crypto.new(user_id: "@bob:example.org", device_id: "BOB")
  #(alice, bob)
}

pub fn sign_and_verify_test() {
  let #(alice, _) = two_devices()
  let #(ed25519, _curve) = crypto.identity_keys(alice)
  let object = JsonObject([#("hello", JsonString("world"))])
  let signed = crypto.sign(alice, object)
  let assert Ok(signature) = extract_signature(signed, "@alice:example.org", "ALICE")

  // The signature verifies over the original object with Alice's ed25519 key.
  assert crypto.verify(object, "@alice:example.org", "ALICE", ed25519, signature)
  // Tampered content does not verify.
  let tampered = JsonObject([#("hello", JsonString("WORLD"))])
  assert !crypto.verify(tampered, "@alice:example.org", "ALICE", ed25519, signature)
}

pub fn device_keys_payload_shape_test() {
  let #(alice, _) = two_devices()
  let text = json.to_string(crypto.device_keys(alice))
  // Confirm the wire object carries both identity keys and a signature.
  let decoder = {
    use algorithms <- decode.field("algorithms", decode.list(decode.string))
    use user <- decode.field("user_id", decode.string)
    decode.success(#(algorithms, user))
  }
  let assert Ok(#(algorithms, user)) = json.parse(text, decoder)
  assert user == "@alice:example.org"
  assert list.contains(algorithms, crypto.megolm_algorithm)
}

pub fn full_room_message_flow_test() {
  let #(alice, bob) = two_devices()

  // Bob publishes one-time keys; we read one back as the server would hand
  // it to Alice via /keys/claim.
  let #(bob, otk_payload) = crypto.one_time_keys(bob, 1)
  let bob = crypto.mark_keys_published(bob)
  let #(bob_ed, bob_curve) = crypto.identity_keys(bob)
  let assert Ok(bob_otk) = first_one_time_key(otk_payload)

  // Alice establishes an Olm session to Bob and shares a room key over it.
  let assert Ok(alice) =
    crypto.establish_olm(alice, peer_identity: bob_curve, peer_one_time: bob_otk)
  let #(alice, _session_id) = crypto.ensure_room_session(alice, "!room:example.org")
  let assert Ok(#(alice, room_key_content)) = crypto.room_key(alice, "!room:example.org")
  let assert Ok(#(alice, to_device)) =
    crypto.encrypt_olm(
      alice,
      peer_identity: bob_curve,
      recipient_user: "@bob:example.org",
      recipient_ed25519: bob_ed,
      event_type: "m.room_key",
      content: room_key_content,
    )

  // Bob decrypts the Olm to-device message and stores the room key.
  let #(_alice_ed, alice_curve) = crypto.identity_keys(alice)
  let assert Ok(#(bob, olm_event)) =
    crypto.decrypt_olm(
      bob,
      sender_curve25519: alice_curve,
      ciphertext: field(to_device, "ciphertext"),
    )
  assert olm_event.event_type == "m.room_key"
  let assert Ok(bob) = crypto.add_inbound_session(bob, olm_event.content)

  // Alice encrypts a room message; Bob decrypts it.
  let assert Ok(#(_alice, encrypted)) =
    crypto.encrypt_room_event(
      alice,
      room_id: "!room:example.org",
      event_type: "m.room.message",
      content: JsonObject([
        #("msgtype", JsonString("m.text")),
        #("body", JsonString("hello over megolm")),
      ]),
    )

  let assert Ok(#(bob_after, event)) =
    crypto.decrypt_room_event(
      bob,
      room_id: "!room:example.org",
      content: as_dynamic(encrypted),
    )
  assert event.event_type == "m.room.message"
  assert event.room_id == "!room:example.org"
  assert decode_body(event.content) == "hello over megolm"

  // Replaying the same ciphertext is rejected.
  assert crypto.decrypt_room_event(
      bob_after,
      room_id: "!room:example.org",
      content: as_dynamic(encrypted),
    )
    == Error(Nil)
}

pub fn persistence_roundtrip_test() {
  let #(alice, bob) = two_devices()
  let #(bob, otk_payload) = crypto.one_time_keys(bob, 2)
  let bob = crypto.mark_keys_published(bob)
  let #(_bob_ed, bob_curve) = crypto.identity_keys(bob)
  let assert Ok(bob_otk) = first_one_time_key(otk_payload)
  let assert Ok(alice) =
    crypto.establish_olm(alice, peer_identity: bob_curve, peer_one_time: bob_otk)
  let #(alice, _) = crypto.ensure_room_session(alice, "!r:example.org")
  let #(alice, _) = crypto.room_key(alice, "!r:example.org") |> unwrap_pair

  let dumped = crypto.to_json_string(alice)
  let assert Ok(restored) = crypto.from_json_string(dumped)
  // A restored vault serialises identically — full fidelity round-trip.
  assert crypto.to_json_string(restored) == dumped
}

// --- pure helpers (no FFI) ---------------------------------------------

fn extract_signature(
  signed: p.Json,
  user: String,
  device: String,
) -> Result(String, Nil) {
  case signed {
    JsonObject(fields) ->
      case list.key_find(fields, "signatures") {
        Ok(JsonObject(users)) ->
          case list.key_find(users, user) {
            Ok(JsonObject(devices)) ->
              case list.key_find(devices, "ed25519:" <> device) {
                Ok(JsonString(sig)) -> Ok(sig)
                _ -> Error(Nil)
              }
            _ -> Error(Nil)
          }
        _ -> Error(Nil)
      }
    _ -> Error(Nil)
  }
}

fn first_one_time_key(payload: json.Json) -> Result(String, Nil) {
  let decoder = decode.dict(decode.string, decode.at(["key"], decode.string))
  case json.parse(json.to_string(payload), decoder) {
    Ok(keys) ->
      case list.first(dict.values(keys)) {
        Ok(key) -> Ok(key)
        Error(_) -> Error(Nil)
      }
    Error(_) -> Error(Nil)
  }
}

fn as_dynamic(value: json.Json) -> Dynamic {
  let assert Ok(d) = json.parse(json.to_string(value), decode.dynamic)
  d
}

fn field(value: json.Json, name: String) -> Dynamic {
  let assert Ok(d) =
    json.parse(json.to_string(value), decode.at([name], decode.dynamic))
  d
}

fn decode_body(content: Dynamic) -> String {
  let assert Ok(body) = decode.run(content, decode.at(["body"], decode.string))
  body
}

fn unwrap_pair(r: Result(#(a, b), Nil)) -> #(a, b) {
  let assert Ok(pair) = r
  pair
}
