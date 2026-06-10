import gleam/option.{Some}
import matrix/crypto/olm

// Establish a session pair: Alice outbound -> Bob inbound via first message.
fn handshake() -> #(olm.Session, olm.Session) {
  let alice = olm.create_account()
  let bob = olm.create_account() |> olm.generate_one_time_keys(1)

  let #(_, bob_identity) = olm.identity_keys(bob)
  let assert [#(_id, bob_otk), ..] = olm.unpublished_one_time_keys(bob)
  let #(_, alice_identity) = olm.identity_keys(alice)

  let assert Ok(alice_session) =
    olm.create_outbound(alice, their_identity: bob_identity, their_one_time: bob_otk)

  let #(alice_session, msg_type, body) =
    olm.encrypt(alice_session, <<"hello bob":utf8>>)
  assert msg_type == olm.PreKeyMessage

  let assert Ok(olm.Inbound(_account, bob_session, plaintext)) =
    olm.create_inbound(bob, their_identity: alice_identity, body: body)
  assert plaintext == <<"hello bob":utf8>>

  #(alice_session, bob_session)
}

pub fn establish_and_decrypt_test() {
  let _ = handshake()
}

pub fn bidirectional_conversation_test() {
  let #(alice, bob) = handshake()

  // Bob replies (his first send -> creates sending chain, normal message).
  let #(bob, t1, m1) = olm.encrypt(bob, <<"hi alice":utf8>>)
  assert t1 == olm.NormalMessage
  let assert Ok(#(alice, p1)) = olm.decrypt(alice, t1, m1)
  assert p1 == <<"hi alice":utf8>>

  // Alice sends again; now that she has received, she ratchets forward.
  let #(alice, _t2, m2) = olm.encrypt(alice, <<"how are you":utf8>>)
  let assert Ok(#(bob, p2)) = olm.decrypt(bob, olm.NormalMessage, m2)
  assert p2 == <<"how are you":utf8>>

  // A few more rounds to exercise repeated DH ratchet steps.
  let #(bob, _t3, m3) = olm.encrypt(bob, <<"great thanks":utf8>>)
  let assert Ok(#(alice, p3)) = olm.decrypt(alice, olm.NormalMessage, m3)
  assert p3 == <<"great thanks":utf8>>

  let #(_alice, _t4, m4) = olm.encrypt(alice, <<"glad to hear":utf8>>)
  let assert Ok(#(_bob, p4)) = olm.decrypt(bob, olm.NormalMessage, m4)
  assert p4 == <<"glad to hear":utf8>>
}

pub fn out_of_order_within_chain_test() {
  let #(alice, bob) = handshake()
  let #(alice, _, _m1) = olm.encrypt(alice, <<"hint":utf8>>)
  // Alice sends two more on the same chain; deliver them in reverse.
  let #(alice, t2, m2) = olm.encrypt(alice, <<"second":utf8>>)
  let #(_alice, t3, m3) = olm.encrypt(alice, <<"third":utf8>>)

  let assert Ok(#(bob, p3)) = olm.decrypt(bob, t3, m3)
  assert p3 == <<"third":utf8>>
  // The earlier message decrypts from a banked skipped key.
  let assert Ok(#(_bob, p2)) = olm.decrypt(bob, t2, m2)
  assert p2 == <<"second":utf8>>
}

pub fn prekey_phase_ends_after_reply_test() {
  let #(alice, bob) = handshake()
  // Before any reply, Alice's outbound messages stay pre-key type.
  let #(alice, t_pre, _) = olm.encrypt(alice, <<"still prekey":utf8>>)
  assert t_pre == olm.PreKeyMessage

  // Bob replies; once Alice decrypts it, she switches to normal messages.
  let #(_bob, tb, mb) = olm.encrypt(bob, <<"reply":utf8>>)
  let assert Ok(#(alice, _)) = olm.decrypt(alice, tb, mb)
  let #(_alice, t_norm, _) = olm.encrypt(alice, <<"now normal":utf8>>)
  assert t_norm == olm.NormalMessage
}

pub fn wrong_session_fails_test() {
  let #(_alice, bob) = handshake()
  // A different, unrelated session cannot decrypt Bob's messages.
  assert olm.decrypt(bob, olm.NormalMessage, "bm90IGEgcmVhbCBtZXNzYWdl") == Error(Nil)
}

pub fn skip_cap_rejects_huge_gap_test() {
  // A message whose chain index is implausibly far ahead must be refused
  // rather than banking millions of skipped keys (a memory-exhaustion guard).
  let alice = olm.create_account()
  let bob = olm.create_account() |> olm.generate_one_time_keys(1)
  let #(_, bob_identity) = olm.identity_keys(bob)
  let #(_, alice_identity) = olm.identity_keys(alice)
  let assert [#(_id, bob_otk), ..] = olm.unpublished_one_time_keys(bob)
  let assert Ok(session) =
    olm.create_outbound(alice, their_identity: bob_identity, their_one_time: bob_otk)

  // Advance the sender ~2100 messages without delivering any; the last is
  // past the 2000-step cap.
  let body = encrypt_n(session, 2100, "")
  assert olm.create_inbound(bob, their_identity: alice_identity, body: body)
    == Error(Nil)
}

fn encrypt_n(session: olm.Session, n: Int, last: String) -> String {
  case n <= 0 {
    True -> last
    False -> {
      let #(session, _t, body) = olm.encrypt(session, <<"x":utf8>>)
      encrypt_n(session, n - 1, body)
    }
  }
}

pub fn matches_inbound_test() {
  let alice = olm.create_account()
  let bob = olm.create_account() |> olm.generate_one_time_keys(1)
  let #(_, bob_identity) = olm.identity_keys(bob)
  let assert [#(_id, bob_otk), ..] = olm.unpublished_one_time_keys(bob)
  let assert Ok(session) =
    olm.create_outbound(alice, their_identity: bob_identity, their_one_time: bob_otk)
  let #(session, _t, body) = olm.encrypt(session, <<"x":utf8>>)
  // From Alice's side the outbound session should recognise its own pre-key.
  assert olm.matches_inbound(session, body) == True
  let assert Some(_) = session.prekey
}
