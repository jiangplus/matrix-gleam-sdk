// Internal bridge between the compiled Gleam modules and idiomatic
// JavaScript: it converts Gleam's Result/Option/List/Dict/BitArray and the
// record shapes into plain JS values, and back. Nothing here is part of the
// public API — see index.ts.

import { Ok, toList, BitArray } from "../build/dev/javascript/prelude.mjs";
import { Some, None } from "../build/dev/javascript/gleam_stdlib/gleam/option.mjs";
import { to_list as dictEntries } from "../build/dev/javascript/gleam_stdlib/gleam/dict.mjs";
import * as gjson from "../build/dev/javascript/gleam_json/gleam/json.mjs";
import {
  Network,
  Server,
  RateLimited,
  Unexpected,
} from "../build/dev/javascript/matrix/matrix/error.mjs";
import { MatrixError } from "./error";

export * as facade from "../build/dev/javascript/matrix/matrix.mjs";
export * as syncMod from "../build/dev/javascript/matrix/matrix/sync.mjs";
export * as apiMod from "../build/dev/javascript/matrix/matrix/api.mjs";
export { MatrixError };

function toError(value: any): MatrixError {
  if (value instanceof Server)
    return new MatrixError("server", value.message, value.status, value.code);
  if (value instanceof RateLimited)
    return new MatrixError(
      "rate_limited",
      "rate limited",
      undefined,
      undefined,
      value.retry_after_ms,
    );
  if (value instanceof Network)
    return new MatrixError("network", value.message);
  if (value instanceof Unexpected)
    return new MatrixError("unexpected", value.message);
  return new MatrixError("unexpected", String(value));
}

/** Await a Gleam `Promise(Result(T, Error))`: resolve Ok, throw on Error. */
export async function call<T>(promise: Promise<any>, convert?: (v: any) => T): Promise<T> {
  const result = await promise;
  if (result instanceof Ok) {
    return convert ? convert(result[0]) : (result[0] as T);
  }
  throw toError(result[0]);
}

/** Unwrap a synchronous Gleam `Result`. */
export function unwrap<T>(result: any, convert?: (v: any) => T): T {
  if (result instanceof Ok) return convert ? convert(result[0]) : result[0];
  throw toError(result[0]);
}

// --- Option ------------------------------------------------------------

export function opt<T>(option: any): T | null {
  return option instanceof Some ? option[0] : null;
}

export function some(value: any): any {
  return new Some(value);
}

export function none(): any {
  return new None();
}

export function optionOf(value: any | null | undefined): any {
  return value === null || value === undefined ? new None() : new Some(value);
}

// --- List / Dict -------------------------------------------------------

export function arrayOf<T>(list: any, convert?: (v: any) => T): T[] {
  const arr = list.toArray();
  return convert ? arr.map(convert) : arr;
}

export function gleamList(values: any[]): any {
  return toList(values);
}

export function dictToObject<T>(dict: any, convert?: (v: any) => T): Record<string, T> {
  const out: Record<string, T> = {};
  for (const pair of dictEntries(dict).toArray()) {
    out[pair[0]] = convert ? convert(pair[1]) : pair[1];
  }
  return out;
}

// --- Bytes -------------------------------------------------------------

export function bytesOf(bitArray: any): Uint8Array {
  return bitArray.rawBuffer.subarray(0, bitArray.byteSize);
}

export function bitArrayOf(bytes: Uint8Array): any {
  return new BitArray(bytes);
}

// --- JSON --------------------------------------------------------------

/** Convert an arbitrary JS value into a `gleam/json` value. */
export function toGleamJson(value: any): any {
  if (value === null || value === undefined) return gjson.null$();
  switch (typeof value) {
    case "string":
      return gjson.string(value);
    case "boolean":
      return gjson.bool(value);
    case "number":
      return Number.isInteger(value) ? gjson.int(value) : gjson.float(value);
  }
  if (Array.isArray(value)) {
    return gjson.preprocessed_array(toList(value.map(toGleamJson)));
  }
  return gjson.object(
    toList(Object.entries(value).map(([k, v]) => [k, toGleamJson(v)])),
  );
}

/** A `List(#(String, Json))` from a JS object — used for message content. */
export function jsonFields(value: Record<string, any>): any {
  return toList(Object.entries(value).map(([k, v]) => [k, toGleamJson(v)]));
}
