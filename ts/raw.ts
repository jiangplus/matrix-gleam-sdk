// Lower-level access to the compiled Gleam modules — the end-to-end
// encryption engine and the crypto primitives. These expose the raw,
// Gleam-shaped API (Result/Option/BitArray); consult the Gleam source for
// exact signatures. Most apps only need the typed `MatrixClient`.

export * as crypto from "../build/dev/javascript/matrix/matrix/crypto.mjs";
export * as e2ee from "../build/dev/javascript/matrix/matrix/e2ee.mjs";
export * as olm from "../build/dev/javascript/matrix/matrix/crypto/olm.mjs";
export * as megolm from "../build/dev/javascript/matrix/matrix/crypto/megolm.mjs";
export * as crossSigning from "../build/dev/javascript/matrix/matrix/crypto/cross_signing.mjs";
export * as verification from "../build/dev/javascript/matrix/matrix/crypto/verification.mjs";
export * as secretStorage from "../build/dev/javascript/matrix/matrix/crypto/secret_storage.mjs";
export * as keyBackup from "../build/dev/javascript/matrix/matrix/crypto/key_backup.mjs";
export * as primitives from "../build/dev/javascript/matrix/matrix/crypto/primitives.mjs";
