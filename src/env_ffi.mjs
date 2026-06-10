// Minimal dotenv support for the examples, using Node's built-in env-file
// loader (Node 20.6+ / Bun / Deno). No dependency, no parser of our own.

import { Ok, Error as GError } from "./gleam.mjs";

export function loadEnvFile(path) {
  try {
    process.loadEnvFile(path);
    return new Ok(undefined);
  } catch (err) {
    return new GError(String(err?.message ?? err));
  }
}

export function getEnv(key) {
  const value = process.env[key];
  return value === undefined ? new GError(undefined) : new Ok(value);
}
