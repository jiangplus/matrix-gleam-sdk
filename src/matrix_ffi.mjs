import { Ok, Error, BitArray } from "./gleam.mjs";

const bytesOf = (bitArray) => bitArray.rawBuffer.subarray(0, bitArray.byteSize);

// Perform an HTTP request and resolve with Ok(#(status, body_text)),
// or Error(message) if the request itself failed (network, DNS, CORS...).
// Never rejects.
export async function fetchJson(method, url, token, body) {
  const headers = {};
  if (token !== "") headers["Authorization"] = `Bearer ${token}`;
  const options = { method, headers };
  if (body !== "") {
    headers["Content-Type"] = "application/json";
    options.body = body;
  }
  try {
    const response = await globalThis.fetch(url, options);
    const text = await response.text();
    return new Ok([response.status, text]);
  } catch (err) {
    return new Error(String(err?.message ?? err));
  }
}

// Upload raw bytes with a caller-chosen Content-Type. Resolves with
// Ok(#(status, body_text)) — the JSON body carries the mxc:// URI.
export async function uploadBytes(url, token, contentType, bitArray) {
  const headers = { "Content-Type": contentType };
  if (token !== "") headers["Authorization"] = `Bearer ${token}`;
  try {
    const response = await globalThis.fetch(url, {
      method: "POST",
      headers,
      body: bytesOf(bitArray),
    });
    const text = await response.text();
    return new Ok([response.status, text]);
  } catch (err) {
    return new Error(String(err?.message ?? err));
  }
}

// Download raw bytes. Resolves with Ok(#(status, BitArray)).
export async function downloadBytes(url, token) {
  const headers = {};
  if (token !== "") headers["Authorization"] = `Bearer ${token}`;
  try {
    const response = await globalThis.fetch(url, { method: "GET", headers });
    const buffer = new Uint8Array(await response.arrayBuffer());
    return new Ok([response.status, new BitArray(buffer)]);
  } catch (err) {
    return new Error(String(err?.message ?? err));
  }
}

// Transaction IDs must be unique per access token. Wall clock plus a
// process-local counter is unique enough without needing a crypto dep.
let counter = 0;
export function transactionId() {
  counter += 1;
  return `gleam.${Date.now()}.${counter}`;
}
