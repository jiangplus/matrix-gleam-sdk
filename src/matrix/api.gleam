//// Low-level plumbing: the `Client` record and the single function that
//// every endpoint goes through. Higher-level operations live in `matrix`
//// and `matrix/sync`; you only need this module directly if you want to
//// call an endpoint the SDK does not wrap.

import gleam/dynamic.{type Dynamic}
import gleam/dynamic/decode.{type Decoder}
import gleam/javascript/promise.{type Promise}
import gleam/json.{type Json}
import gleam/option.{type Option, None, Some}
import gleam/result
import gleam/string
import gleam/uri
import matrix/error.{type Error}

/// An authenticated connection to a homeserver. Obtain one with
/// `matrix.login` or `matrix.restore`; it is an immutable value, so it can
/// be freely shared and copied.
pub type Client {
  Client(
    /// Base URL of the homeserver, without a trailing slash,
    /// e.g. `"https://matrix.org"`.
    homeserver: String,
    access_token: String,
    /// The full Matrix ID of the logged-in user, e.g. `"@alice:matrix.org"`.
    user_id: String,
    device_id: String,
  )
}

pub type Method {
  Get
  Post
  Put
  Delete
}

/// A `Client` with no access token, used for endpoints that do not require
/// authentication (`/login`, `/versions`). Trailing slashes are trimmed.
pub fn anonymous(homeserver: String) -> Client {
  let homeserver = case string.ends_with(homeserver, "/") {
    True -> string.drop_end(homeserver, 1)
    False -> homeserver
  }
  Client(homeserver:, access_token: "", user_id: "", device_id: "")
}

/// Percent-encode a path segment. Room IDs, event IDs and user IDs all
/// contain characters that are not safe in URL paths.
pub fn encode(segment: String) -> String {
  uri.percent_encode(segment)
}

/// Make a request and return the response body as untyped JSON.
/// Matrix error responses are turned into `error.Server` / `error.RateLimited`.
pub fn request(
  client: Client,
  method: Method,
  path: String,
  query: List(#(String, String)),
  body: Option(Json),
) -> Promise(Result(Dynamic, Error)) {
  let url = client.homeserver <> path <> query_string(query)
  let payload = case body {
    Some(json) -> json.to_string(json)
    None -> ""
  }
  use outcome <- promise.map(do_fetch(
    method_name(method),
    url,
    client.access_token,
    payload,
  ))
  case outcome {
    Ok(#(status, text)) if status >= 200 && status < 300 ->
      json.parse(empty_to_object(text), decode.dynamic)
      |> result.replace_error(error.Unexpected("Response is not valid JSON"))
    Ok(#(status, text)) -> Error(error_from_body(status, text))
    Error(message) -> Error(error.Network(message))
  }
}

/// Some endpoints answer 2xx with an empty body; treat it as `{}` so the
/// JSON decoders (which expect at least an object) succeed.
fn empty_to_object(text: String) -> String {
  case string.trim(text) {
    "" -> "{}"
    _ -> text
  }
}

/// Like `request`, but returns the HTTP status code alongside the decoded
/// JSON body for *any* response, instead of mapping non-2xx to an error. This
/// is what User-Interactive Authentication needs: a 401 carries the `session`
/// and `flows` in its body, which a plain error would discard.
pub fn request_status(
  client: Client,
  method: Method,
  path: String,
  query: List(#(String, String)),
  body: Option(Json),
) -> Promise(Result(#(Int, Dynamic), Error)) {
  let url = client.homeserver <> path <> query_string(query)
  let payload = case body {
    Some(json) -> json.to_string(json)
    None -> ""
  }
  use outcome <- promise.map(do_fetch(
    method_name(method),
    url,
    client.access_token,
    payload,
  ))
  case outcome {
    Ok(#(status, text)) ->
      json.parse(empty_to_object(text), decode.dynamic)
      |> result.map(fn(body) { #(status, body) })
      |> result.replace_error(error.Unexpected("Response is not valid JSON"))
    Error(message) -> Error(error.Network(message))
  }
}

/// Like `request`, but additionally decodes the response body.
pub fn expect(
  client: Client,
  method: Method,
  path: String,
  query: List(#(String, String)),
  body: Option(Json),
  decoder: Decoder(t),
) -> Promise(Result(t, Error)) {
  use response <- promise.map_try(request(client, method, path, query, body))
  decode.run(response, decoder)
  |> result.replace_error(error.Unexpected(
    "Response from " <> path <> " did not have the expected shape",
  ))
}

/// Upload raw bytes to the content repository with the given Content-Type,
/// returning the decoded JSON response (which carries the `content_uri`).
pub fn upload(
  client: Client,
  path: String,
  query: List(#(String, String)),
  content_type: String,
  data: BitArray,
) -> Promise(Result(Dynamic, Error)) {
  let url = client.homeserver <> path <> query_string(query)
  use outcome <- promise.map(do_upload(
    url,
    client.access_token,
    content_type,
    data,
  ))
  case outcome {
    Ok(#(status, text)) if status >= 200 && status < 300 ->
      json.parse(text, decode.dynamic)
      |> result.replace_error(error.Unexpected("Upload response is not JSON"))
    Ok(#(status, text)) -> Error(error_from_body(status, text))
    Error(message) -> Error(error.Network(message))
  }
}

/// Download raw bytes from an authenticated media endpoint.
pub fn download(client: Client, path: String) -> Promise(Result(BitArray, Error)) {
  use outcome <- promise.map(do_download(
    client.homeserver <> path,
    client.access_token,
  ))
  case outcome {
    Ok(#(status, bytes)) if status >= 200 && status < 300 -> Ok(bytes)
    Ok(#(status, _bytes)) ->
      Error(error.Server(status, "M_UNKNOWN", "media download failed"))
    Error(message) -> Error(error.Network(message))
  }
}

/// A fresh transaction ID for `PUT /send` and `PUT /redact`. Unique within
/// this process and access token, as the spec requires for idempotency.
@external(javascript, "../matrix_ffi.mjs", "transactionId")
pub fn transaction_id() -> String

/// Turn a Matrix error body like `{"errcode": "M_FORBIDDEN", "error": "..."}`
/// into an `Error`. Exposed for tests.
pub fn error_from_body(status: Int, text: String) -> Error {
  let decoder = {
    use code <- decode.optional_field("errcode", "M_UNKNOWN", decode.string)
    use message <- decode.optional_field("error", "", decode.string)
    use retry <- decode.optional_field("retry_after_ms", 1000, decode.int)
    decode.success(#(code, message, retry))
  }
  case json.parse(text, decoder) {
    Ok(#("M_LIMIT_EXCEEDED", _, retry)) -> error.RateLimited(retry)
    Ok(#(code, message, _)) -> error.Server(status, code, message)
    Error(_) -> error.Server(status, "M_UNKNOWN", text)
  }
}

fn query_string(query: List(#(String, String))) -> String {
  case query {
    [] -> ""
    _ -> "?" <> uri.query_to_string(query)
  }
}

fn method_name(method: Method) -> String {
  case method {
    Get -> "GET"
    Post -> "POST"
    Put -> "PUT"
    Delete -> "DELETE"
  }
}

@external(javascript, "../matrix_ffi.mjs", "uploadBytes")
fn do_upload(
  url: String,
  token: String,
  content_type: String,
  data: BitArray,
) -> Promise(Result(#(Int, String), String))

@external(javascript, "../matrix_ffi.mjs", "downloadBytes")
fn do_download(
  url: String,
  token: String,
) -> Promise(Result(#(Int, BitArray), String))

@external(javascript, "../matrix_ffi.mjs", "fetchJson")
fn do_fetch(
  method: String,
  url: String,
  token: String,
  body: String,
) -> Promise(Result(#(Int, String), String))
