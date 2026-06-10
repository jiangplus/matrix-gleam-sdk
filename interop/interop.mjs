// Cross-implementation interop: encrypt with libolm (the reference C
// implementation, via its official WASM build) and decrypt with this Gleam
// SDK, and vice versa, for both the Megolm and Olm ratchets. If the byte
// formats and key schedules weren't exact, none of this would round-trip.
//
// Run with: node interop/interop.mjs   (from the project root, after
// `gleam build` and `npm install @matrix-org/olm`).

import Olm from "@matrix-org/olm";
import { BitArray, Ok } from "../build/dev/javascript/prelude.mjs";
import * as megolm from "../build/dev/javascript/matrix/matrix/crypto/megolm.mjs";
import * as olm from "../build/dev/javascript/matrix/matrix/crypto/olm.mjs";

const enc = (s) => new BitArray(new TextEncoder().encode(s));
const dec = (ba) => new TextDecoder().decode(ba.rawBuffer.subarray(0, ba.byteSize));
const unwrap = (r) => {
  if (!(r instanceof Ok)) throw new Error("expected Ok, got Error from Gleam");
  return r[0];
};

let passed = 0;
function check(label, cond) {
  if (!cond) throw new Error("FAIL: " + label);
  console.log("  ✓ " + label);
  passed++;
}

await Olm.init();

// === Megolm: libolm sender -> Gleam receiver ===========================
{
  const ogs = new Olm.OutboundGroupSession();
  ogs.create();
  const sessionKey = ogs.session_key();
  const c0 = ogs.encrypt("from libolm 0");
  const c1 = ogs.encrypt("from libolm 1");

  const inbound = unwrap(megolm.import_inbound(sessionKey));
  const [i0, p0] = unwrap(megolm.decrypt(inbound, c0));
  const [i1, p1] = unwrap(megolm.decrypt(inbound, c1));
  check("megolm libolm->gleam msg0", i0 === 0 && dec(p0) === "from libolm 0");
  check("megolm libolm->gleam msg1", i1 === 1 && dec(p1) === "from libolm 1");
  check(
    "megolm session id agrees",
    megolm.inbound_id(inbound) === ogs.session_id(),
  );
  ogs.free();
}

// === Megolm: Gleam sender -> libolm receiver ===========================
{
  let out = megolm.create_outbound();
  const sessionKey = megolm.outbound_session_key(out);
  const [out1, body0] = megolm.encrypt(out, enc("from gleam 0"));
  const [, body1] = megolm.encrypt(out1, enc("from gleam 1"));

  const igs = new Olm.InboundGroupSession();
  igs.create(sessionKey);
  const r0 = igs.decrypt(body0);
  const r1 = igs.decrypt(body1);
  check("megolm gleam->libolm msg0", r0.plaintext === "from gleam 0" && r0.message_index === 0);
  check("megolm gleam->libolm msg1", r1.plaintext === "from gleam 1" && r1.message_index === 1);
  igs.free();
}

// === Olm: Gleam (Alice) -> libolm (Bob) ================================
{
  const bob = new Olm.Account();
  bob.create();
  bob.generate_one_time_keys(1);
  const bobId = JSON.parse(bob.identity_keys());
  const bobOtks = JSON.parse(bob.one_time_keys()).curve25519;
  const bobOtk = Object.values(bobOtks)[0];
  bob.mark_keys_as_published();

  const alice = olm.create_account();
  const session = unwrap(olm.create_outbound(alice, bobId.curve25519, bobOtk));
  const [, msgType, body] = olm.encrypt(session, enc("hi bob, from gleam"));
  check("olm gleam->libolm is prekey", msgType instanceof olm.PreKeyMessage);

  const bobSession = new Olm.Session();
  bobSession.create_inbound(bob, body);
  const plaintext = bobSession.decrypt(0, body);
  check("olm gleam->libolm decrypt", plaintext === "hi bob, from gleam");
  bob.free();
}

// === Olm: libolm (Alice) -> Gleam (Bob), with reply ====================
{
  const aliceL = new Olm.Account();
  aliceL.create();
  const aliceId = JSON.parse(aliceL.identity_keys());

  let bob = olm.create_account();
  bob = olm.generate_one_time_keys(bob, 1);
  const bobIds = olm.identity_keys(bob); // [ed25519, curve25519]
  const bobOtkEntry = olm.unpublished_one_time_keys(bob).toArray()[0]; // [id, pub]
  const bobOtkPub = bobOtkEntry[1];

  const aliceSession = new Olm.Session();
  aliceSession.create_outbound(aliceL, bobIds[1], bobOtkPub);
  const encrypted = aliceSession.encrypt("hi bob, from libolm");
  check("olm libolm->gleam is prekey", encrypted.type === 0);

  const inbound = unwrap(
    olm.create_inbound(bob, aliceId.curve25519, encrypted.body),
  );
  // Inbound(account, session, plaintext)
  check("olm libolm->gleam decrypt", dec(inbound.plaintext) === "hi bob, from libolm");

  // Reply: Gleam Bob -> libolm Alice (normal message after receiving).
  const [, mtype, replyBody] = olm.encrypt(
    inbound.session,
    enc("hi alice, from gleam"),
  );
  check("olm reply is normal", mtype instanceof olm.NormalMessage);
  const replyType = mtype instanceof olm.PreKeyMessage ? 0 : 1;
  const got = aliceSession.decrypt(replyType, replyBody);
  check("olm libolm decrypts gleam reply", got === "hi alice, from gleam");
  aliceL.free();
}

console.log(`\n${passed} interop checks passed against libolm ` + Olm.get_library_version().join("."));
