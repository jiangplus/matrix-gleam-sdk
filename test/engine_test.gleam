//// Vault-level edge cases not covered by the happy-path flow: the type-1
//// (normal) Olm message path, Megolm replay across many messages, and error
//// handling.

import gleam/dict
import gleam/dynamic.{type Dynamic}
import gleam/dynamic/decode
import gleam/int
import gleam/json
import gleam/list
import matrix/crypto
import matrix/crypto/primitives.{JsonObject, JsonString}

/// Two key-published vaults plus one of Bob's one-time keys (whose private
/// Bob's vault retains, as the server would hand to Alice via /keys/claim).
fn setup() -> #(crypto.Vault, crypto.Vault, String) {
  let #(alice, _) = crypto.one_time_keys(crypto.new("@a:x", "A"), 2)
  let alice = crypto.mark_keys_published(alice)
  let #(bob, payload) = crypto.one_time_keys(crypto.new("@b:x", "B"), 2)
  let bob = crypto.mark_keys_published(bob)
  #(alice, bob, first_key(payload))
}

fn first_key(payload: json.Json) -> String {
  let decoder = decode.dict(decode.string, decode.at(["key"], decode.string))
  let assert Ok(keys) = json.parse(json.to_string(payload), decoder)
  let assert Ok(otk) = list.first(dict.values(keys))
  otk
}

pub fn olm_bidirectional_through_vaults_test() {
  let #(alice, bob, bob_otk) = setup()
  let #(_bob_ed, bob_curve) = crypto.identity_keys(bob)
  let #(_alice_ed, alice_curve) = crypto.identity_keys(alice)

  // Alice -> Bob: a pre-key (type 0) message.
  let assert Ok(alice) =
    crypto.establish_olm(alice, peer_identity: bob_curve, peer_one_time: bob_otk)
  let assert Ok(#(alice, to_bob)) =
    crypto.encrypt_olm(
      alice,
      peer_identity: bob_curve,
      recipient_user: "@b:x",
      recipient_ed25519: bob_ed_of(bob),
      event_type: "m.dummy",
      content: JsonObject([]),
    )
  let assert Ok(#(bob, _)) =
    crypto.decrypt_olm(bob, sender_curve25519: alice_curve, ciphertext: field(to_bob, "ciphertext"))

  // Bob -> Alice: now a normal (type 1) message on the established session.
  let assert Ok(#(_bob, to_alice)) =
    crypto.encrypt_olm(
      bob,
      peer_identity: alice_curve,
      recipient_user: "@a:x",
      recipient_ed25519: alice_ed_of(alice),
      event_type: "m.room_key_request",
      content: JsonObject([#("action", JsonString("request"))]),
    )
  let assert Ok(#(_alice, decrypted)) =
    crypto.decrypt_olm(alice, sender_curve25519: bob_curve, ciphertext: field(to_alice, "ciphertext"))
  assert decrypted.event_type == "m.room_key_request"
}

pub fn megolm_many_messages_and_replay_test() {
  let #(alice, bob, bob_otk) = setup()
  let #(_bob_ed, bob_curve) = crypto.identity_keys(bob)
  let #(_alice_ed, alice_curve) = crypto.identity_keys(alice)

  let assert Ok(alice) =
    crypto.establish_olm(alice, peer_identity: bob_curve, peer_one_time: bob_otk)
  let #(alice, _sid) = crypto.ensure_room_session(alice, "!r:x")
  let assert Ok(#(alice, key)) = crypto.room_key(alice, "!r:x")
  let assert Ok(#(alice, to_bob)) =
    crypto.encrypt_olm(
      alice,
      peer_identity: bob_curve,
      recipient_user: "@b:x",
      recipient_ed25519: bob_ed_of(bob),
      event_type: "m.room_key",
      content: key,
    )
  let assert Ok(#(bob, key_event)) =
    crypto.decrypt_olm(bob, sender_curve25519: alice_curve, ciphertext: field(to_bob, "ciphertext"))
  let assert Ok(bob) = crypto.add_inbound_session(bob, key_event.content)

  // Send three messages; collect the encrypted events.
  let #(_alice, encrypted) =
    list.fold([1, 2, 3], #(alice, []), fn(acc, n) {
      let #(v, list) = acc
      let assert Ok(#(v, e)) =
        crypto.encrypt_room_event(v, "!r:x", "m.room.message", JsonObject([
          #("body", JsonString("msg" <> int.to_string(n))),
        ]))
      #(v, [e, ..list])
    })
  let messages = list.reverse(encrypted)

  // Bob decrypts all three, threading his vault.
  let #(bob, bodies) =
    list.fold(messages, #(bob, []), fn(acc, e) {
      let #(v, list) = acc
      let assert Ok(#(v, event)) = crypto.decrypt_room_event(v, "!r:x", as_dynamic(e))
      #(v, [decode_body(event.content), ..list])
    })
  assert list.reverse(bodies) == ["msg1", "msg2", "msg3"]

  // Replaying the first message is rejected (ratchet index already seen).
  let assert Ok(first) = list.first(messages)
  assert crypto.decrypt_room_event(bob, "!r:x", as_dynamic(first)) == Error(Nil)
}

pub fn olm_wrong_recipient_key_rejected_test() {
  // Spec check: an Olm event that names the wrong recipient signing key must
  // be discarded even though the Olm layer decrypts fine.
  let #(alice, bob, bob_otk) = setup()
  let #(_bob_ed, bob_curve) = crypto.identity_keys(bob)
  let #(_alice_ed, alice_curve) = crypto.identity_keys(alice)
  let assert Ok(alice) =
    crypto.establish_olm(alice, peer_identity: bob_curve, peer_one_time: bob_otk)
  let assert Ok(#(_alice, to_bob)) =
    crypto.encrypt_olm(
      alice,
      peer_identity: bob_curve,
      recipient_user: "@b:x",
      recipient_ed25519: "wrong-signing-key",
      event_type: "m.dummy",
      content: JsonObject([]),
    )
  assert crypto.decrypt_olm(
      bob,
      sender_curve25519: alice_curve,
      ciphertext: field(to_bob, "ciphertext"),
    )
    == Error(Nil)
}

pub fn decrypt_unknown_session_fails_test() {
  let vault = crypto.new("@a:x", "A")
  // No inbound session for this id -> Error, not a crash.
  let content =
    as_dynamic(json.object([
      #("algorithm", json.string(crypto.megolm_algorithm)),
      #("session_id", json.string("UNKNOWN")),
      #("ciphertext", json.string("AAAA")),
    ]))
  assert crypto.decrypt_room_event(vault, "!r:x", content) == Error(Nil)
}

pub fn from_json_string_rejects_garbage_test() {
  assert crypto.from_json_string("not json at all") == Error(Nil)
  assert crypto.from_json_string("{}") == Error(Nil)
}

// --- helpers -----------------------------------------------------------

fn bob_ed_of(bob: crypto.Vault) -> String {
  let #(ed, _curve) = crypto.identity_keys(bob)
  ed
}

fn alice_ed_of(alice: crypto.Vault) -> String {
  let #(ed, _curve) = crypto.identity_keys(alice)
  ed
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
