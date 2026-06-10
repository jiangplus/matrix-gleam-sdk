// Cryptographic primitives for Matrix E2EE, backed by the runtime's built-in
// `node:crypto`. Everything here is synchronous, which keeps the Olm and
// Megolm ratchets — which chain hundreds of HMAC calls — as ordinary pure
// Gleam rather than promise soup.
//
// Works on any runtime that implements `node:crypto`: Node, Bun, Deno.
// Browsers (async WebCrypto, no raw X25519/Ed25519) are out of scope for E2EE.

import crypto from "node:crypto";
import { BitArray, Ok, Error as GError } from "./gleam.mjs";

// --- BitArray <-> Uint8Array -------------------------------------------

// Gleam BitArrays on JS are byte-aligned in every path we use (base64
// decode, bit-string concatenation of byte values), so bitOffset is 0.
function bytes(bitArray) {
  if (bitArray.bitOffset === 0) {
    return bitArray.rawBuffer.subarray(0, bitArray.byteSize);
  }
  const out = new Uint8Array(bitArray.byteSize);
  for (let i = 0; i < bitArray.byteSize; i++) out[i] = bitArray.byteAt(i);
  return out;
}

function wrap(uint8) {
  return new BitArray(Uint8Array.from(uint8));
}

// --- Hashing & derivation ----------------------------------------------

export function sha256(data) {
  return wrap(crypto.createHash("sha256").update(bytes(data)).digest());
}

export function hmacSha256(key, data) {
  return wrap(crypto.createHmac("sha256", bytes(key)).update(bytes(data)).digest());
}

export function hkdfSha256(salt, ikm, info, length) {
  const derived = crypto.hkdfSync("sha256", bytes(ikm), bytes(salt), bytes(info), length);
  return wrap(new Uint8Array(derived));
}

// --- AES-256-CBC with PKCS#7 -------------------------------------------

export function aesCbcEncrypt(key, iv, plaintext) {
  const cipher = crypto.createCipheriv("aes-256-cbc", bytes(key), bytes(iv));
  return wrap(Buffer.concat([cipher.update(bytes(plaintext)), cipher.final()]));
}

// Returns Ok(plaintext) or Error(Nil) on bad padding / wrong key.
export function aesCbcDecrypt(key, iv, ciphertext) {
  try {
    const decipher = crypto.createDecipheriv("aes-256-cbc", bytes(key), bytes(iv));
    const out = Buffer.concat([decipher.update(bytes(ciphertext)), decipher.final()]);
    return new Ok(wrap(out));
  } catch (_) {
    return new GError(undefined);
  }
}

// --- AES-256-CTR (used by secret storage; encrypt == decrypt) ----------

export function aesCtr(key, iv, data) {
  const cipher = crypto.createCipheriv("aes-256-ctr", bytes(key), bytes(iv));
  return wrap(Buffer.concat([cipher.update(bytes(data)), cipher.final()]));
}

// --- PBKDF2-HMAC-SHA512 (secret-storage passphrase derivation) ---------

export function pbkdf2Sha512(passphrase, salt, iterations, length) {
  const derived = crypto.pbkdf2Sync(
    Buffer.from(passphrase, "utf8"),
    bytes(salt),
    iterations,
    length,
    "sha512",
  );
  return wrap(derived);
}

// --- Base58 (Bitcoin alphabet; recovery-key representation) ------------

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Encode(data) {
  const input = bytes(data);
  let value = 0n;
  for (const b of input) value = value * 256n + BigInt(b);
  let out = "";
  while (value > 0n) {
    const rem = value % 58n;
    value = value / 58n;
    out = B58[Number(rem)] + out;
  }
  // Preserve leading zero bytes as leading '1's.
  for (let i = 0; i < input.length && input[i] === 0; i++) out = "1" + out;
  return out;
}

// Returns Ok(BitArray) or Error(Nil) on an invalid character.
export function base58Decode(text) {
  let value = 0n;
  for (const ch of text) {
    const idx = B58.indexOf(ch);
    if (idx < 0) return new GError(undefined);
    value = value * 58n + BigInt(idx);
  }
  const out = [];
  while (value > 0n) {
    out.unshift(Number(value % 256n));
    value = value / 256n;
  }
  for (let i = 0; i < text.length && text[i] === "1"; i++) out.unshift(0);
  return new Ok(wrap(Uint8Array.from(out)));
}

// --- Randomness --------------------------------------------------------

export function randomBytes(n) {
  return wrap(crypto.randomBytes(n));
}

// --- Curve25519 (ECDH) -------------------------------------------------
// Keys cross the FFI boundary as raw 32-byte BitArrays; we rebuild Node
// KeyObjects via JWK on each call so Gleam can keep them as plain bytes.

const b64u = (u8) => Buffer.from(u8).toString("base64url");
const fromB64u = (s) => new Uint8Array(Buffer.from(s, "base64url"));

function x25519PublicFrom(raw) {
  return crypto.createPublicKey({
    key: { kty: "OKP", crv: "X25519", x: b64u(bytes(raw)) },
    format: "jwk",
  });
}

function x25519PrivateFrom(raw) {
  // Node's JWK import wants an `x`, but ignores it for private ECDH keys,
  // so a placeholder is fine — the secret derives from `d` alone.
  return crypto.createPrivateKey({
    key: { kty: "OKP", crv: "X25519", d: b64u(bytes(raw)), x: "A".repeat(43) },
    format: "jwk",
  });
}

// Returns #(private_raw, public_raw).
export function x25519Generate() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("x25519");
  const d = privateKey.export({ format: "jwk" }).d;
  const x = publicKey.export({ format: "jwk" }).x;
  return [wrap(fromB64u(d)), wrap(fromB64u(x))];
}

// Public key for a stored private key, as raw bytes.
export function x25519Public(priv) {
  const x = crypto.createPublicKey(x25519PrivateFrom(priv)).export({ format: "jwk" }).x;
  return wrap(fromB64u(x));
}

export function x25519Ecdh(priv, pub) {
  const secret = crypto.diffieHellman({
    privateKey: x25519PrivateFrom(priv),
    publicKey: x25519PublicFrom(pub),
  });
  return wrap(secret);
}

// --- Ed25519 (signatures) ----------------------------------------------

function ed25519PublicFrom(raw) {
  return crypto.createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: b64u(bytes(raw)) },
    format: "jwk",
  });
}

function ed25519PrivateFrom(raw, pubRaw) {
  return crypto.createPrivateKey({
    key: { kty: "OKP", crv: "Ed25519", d: b64u(bytes(raw)), x: b64u(bytes(pubRaw)) },
    format: "jwk",
  });
}

// Returns #(private_raw, public_raw).
export function ed25519Generate() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const d = privateKey.export({ format: "jwk" }).d;
  const x = publicKey.export({ format: "jwk" }).x;
  return [wrap(fromB64u(d)), wrap(fromB64u(x))];
}

export function ed25519Sign(priv, pub, message) {
  const sig = crypto.sign(null, bytes(message), ed25519PrivateFrom(priv, pub));
  return wrap(sig);
}

export function ed25519Verify(pub, message, signature) {
  try {
    return crypto.verify(null, bytes(message), ed25519PublicFrom(pub), bytes(signature));
  } catch (_) {
    return false;
  }
}
