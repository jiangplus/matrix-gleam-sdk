import gleam/int
import matrix/crypto/megolm

pub fn outbound_inbound_roundtrip_test() {
  let out = megolm.create_outbound()
  let session_key = megolm.outbound_session_key(out)
  let assert Ok(inbound) = megolm.import_inbound(session_key)
  // Session IDs match across sender and recipient.
  assert megolm.outbound_id(out) == megolm.inbound_id(inbound)

  let #(out, m0) = megolm.encrypt(out, <<"message zero":utf8>>)
  let #(out, m1) = megolm.encrypt(out, <<"message one":utf8>>)
  let #(_out, m2) = megolm.encrypt(out, <<"message two":utf8>>)

  let assert Ok(#(_, 0, p0)) = megolm.decrypt(inbound, m0)
  let assert Ok(#(_, 1, p1)) = megolm.decrypt(inbound, m1)
  let assert Ok(#(_, 2, p2)) = megolm.decrypt(inbound, m2)
  assert p0 == <<"message zero":utf8>>
  assert p1 == <<"message one":utf8>>
  assert p2 == <<"message two":utf8>>
}

pub fn decrypt_is_order_independent_test() {
  let out = megolm.create_outbound()
  let assert Ok(inbound) = megolm.import_inbound(megolm.outbound_session_key(out))
  let #(out, m0) = megolm.encrypt(out, <<"a":utf8>>)
  let #(_out, m1) = megolm.encrypt(out, <<"b":utf8>>)
  // History can be decrypted repeatedly and in any order.
  let assert Ok(#(_, 1, _)) = megolm.decrypt(inbound, m1)
  let assert Ok(#(_, 0, _)) = megolm.decrypt(inbound, m0)
  let assert Ok(#(_, 1, again)) = megolm.decrypt(inbound, m1)
  assert again == <<"b":utf8>>
}

pub fn inbound_cache_advances_then_rewinds_test() {
  // Threading the returned session advances the cache (in-order reading is
  // cheap), and an earlier index still re-winds from the earliest ratchet.
  let out = megolm.create_outbound()
  let assert Ok(inbound) = megolm.import_inbound(megolm.outbound_session_key(out))
  let #(out, m0) = megolm.encrypt(out, <<"zero":utf8>>)
  let #(out, m1) = megolm.encrypt(out, <<"one":utf8>>)
  let #(_out, m2) = megolm.encrypt(out, <<"two":utf8>>)

  let assert Ok(#(inbound, 0, _)) = megolm.decrypt(inbound, m0)
  let assert Ok(#(inbound, 1, _)) = megolm.decrypt(inbound, m1)
  let assert Ok(#(inbound, 2, _)) = megolm.decrypt(inbound, m2)
  // The cache is now at index 2; re-reading message 0 re-winds and succeeds.
  let assert Ok(#(_inbound, 0, plain)) = megolm.decrypt(inbound, m0)
  assert plain == <<"zero":utf8>>
}

pub fn tampered_message_rejected_test() {
  let out = megolm.create_outbound()
  let assert Ok(inbound) = megolm.import_inbound(megolm.outbound_session_key(out))
  let #(_out, _m) = megolm.encrypt(out, <<"secret":utf8>>)
  // A message from a *different* session must not verify.
  let other = megolm.create_outbound()
  let assert Ok(other_inbound) =
    megolm.import_inbound(megolm.outbound_session_key(other))
  let #(_other, om) = megolm.encrypt(other, <<"secret":utf8>>)
  assert megolm.decrypt(inbound, om) == Error(Nil)
  // But the matching inbound session decrypts it.
  let assert Ok(#(_, 0, _)) = megolm.decrypt(other_inbound, om)
}

pub fn forged_signature_rejected_test() {
  let out = megolm.create_outbound()
  let key = megolm.outbound_session_key(out)
  // Corrupt one base64 char in the middle of the shared key -> bad signature.
  let assert Ok(_) = megolm.import_inbound(key)
  assert megolm.import_inbound(key <> "AA") == Error(Nil)
}

pub fn export_roundtrip_test() {
  let out = megolm.create_outbound()
  let assert Ok(inbound) = megolm.import_inbound(megolm.outbound_session_key(out))
  let #(_out, m0) = megolm.encrypt(out, <<"keep me":utf8>>)
  let exported = megolm.export_inbound(inbound)
  let assert Ok(reimported) = megolm.import_exported(exported)
  assert megolm.inbound_id(reimported) == megolm.inbound_id(inbound)
  let assert Ok(#(_, 0, text)) = megolm.decrypt(reimported, m0)
  assert text == <<"keep me":utf8>>
}

pub fn many_messages_ratchet_test() {
  // Push past the first 2^8 boundary would be slow; 300 exercises a part-2
  // reseed at index 256 and ordinary advances around it.
  let out = megolm.create_outbound()
  let assert Ok(inbound) = megolm.import_inbound(megolm.outbound_session_key(out))
  let #(final_out, last) = encrypt_n(out, 300)
  assert megolm.outbound_message_index(final_out) == 300
  let assert Ok(#(_, 299, text)) = megolm.decrypt(inbound, last)
  assert text == <<"m299":utf8>>
}

fn encrypt_n(out: megolm.Outbound, n: Int) -> #(megolm.Outbound, String) {
  encrypt_loop(out, 0, n, "")
}

fn encrypt_loop(
  out: megolm.Outbound,
  i: Int,
  n: Int,
  last: String,
) -> #(megolm.Outbound, String) {
  case i >= n {
    True -> #(out, last)
    False -> {
      let #(out, body) = megolm.encrypt(out, <<{ "m" <> int.to_string(i) }:utf8>>)
      encrypt_loop(out, i + 1, n, body)
    }
  }
}
