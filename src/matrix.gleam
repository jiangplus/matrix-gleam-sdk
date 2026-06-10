//// A lean Matrix client for Gleam on the JavaScript target.
////
//// ```gleam
//// import gleam/javascript/promise
//// import gleam/option.{None}
//// import matrix
//// import matrix/sync
////
//// pub fn main() {
////   use client <- promise.try_await(matrix.login(
////     homeserver: "https://matrix.org",
////     username: "alice",
////     password: "hunter2",
////   ))
////   use _ <- promise.try_await(
////     matrix.send_text(client, room_id, "Hello from Gleam!"),
////   )
////   sync.stream(client, since: None, handler: fn(batch) {
////     // react to batch.joined here
////     sync.Continue
////   })
//// }
//// ```
////
//// This module wraps the everyday client-server endpoints. The sync loop
//// lives in `matrix/sync`, state aggregation in `matrix/room`, and
//// unwrapped endpoints can be called directly with `matrix/api`.

import gleam/bit_array
import gleam/dynamic.{type Dynamic}
import gleam/dynamic/decode.{type Decoder}
import gleam/int
import gleam/javascript/promise.{type Promise}
import gleam/json.{type Json}
import gleam/list
import gleam/option.{type Option, None, Some}
import gleam/result
import gleam/string
import matrix/api.{type Client, Client, encode}
import matrix/error.{type Error}
import matrix/event.{type Event}

// --- Session -----------------------------------------------------------

/// The spec versions a homeserver supports, e.g. `["v1.11", "v1.12"]`.
/// Requires no authentication; useful as a connectivity check.
pub fn versions(homeserver: String) -> Promise(Result(List(String), Error)) {
  api.expect(
    api.anonymous(homeserver),
    api.Get,
    "/_matrix/client/versions",
    [],
    None,
    decode.at(["versions"], decode.list(decode.string)),
  )
}

/// Log in with a password. `username` may be a localpart (`"alice"`) or a
/// full user ID (`"@alice:matrix.org"`).
pub fn login(
  homeserver homeserver: String,
  username username: String,
  password password: String,
) -> Promise(Result(Client, Error)) {
  let body =
    json.object([
      #("type", json.string("m.login.password")),
      #(
        "identifier",
        json.object([
          #("type", json.string("m.id.user")),
          #("user", json.string(username)),
        ]),
      ),
      #("password", json.string(password)),
      #("initial_device_display_name", json.string("matrix-gleam-sdk")),
    ])
  let anonymous = api.anonymous(homeserver)
  let decoder = {
    use user_id <- decode.field("user_id", decode.string)
    use access_token <- decode.field("access_token", decode.string)
    use device_id <- decode.optional_field("device_id", "", decode.string)
    decode.success(Client(..anonymous, access_token:, user_id:, device_id:))
  }
  api.expect(
    anonymous,
    api.Post,
    "/_matrix/client/v3/login",
    [],
    Some(body),
    decoder,
  )
}

/// Register a new account using a pre-shared registration token
/// (`m.login.registration_token`), returning a logged-in `Client`.
///
/// This drives the User-Interactive Authentication loop: the first request
/// gets a `session`, the token stage is submitted, and the final
/// `m.login.dummy` stage completes registration. `username`/`password` are the
/// desired credentials for the new account.
pub fn register_with_token(
  homeserver homeserver: String,
  username username: String,
  password password: String,
  registration_token registration_token: String,
) -> Promise(Result(Client, Error)) {
  register_loop(api.anonymous(homeserver), username, password, registration_token, None, 0)
}

fn register_loop(
  client: Client,
  username: String,
  password: String,
  token: String,
  auth: Option(Json),
  attempts: Int,
) -> Promise(Result(Client, Error)) {
  case attempts > 6 {
    True ->
      promise.resolve(Error(error.Unexpected(
        "Registration did not complete after several auth stages",
      )))
    False -> {
      let base = [
        #("username", json.string(username)),
        #("password", json.string(password)),
        #("initial_device_display_name", json.string("matrix-gleam-sdk")),
      ]
      let fields = case auth {
        Some(auth) -> [#("auth", auth), ..base]
        None -> base
      }
      use #(status, body) <- promise.try_await(api.request_status(
        client,
        api.Post,
        "/_matrix/client/v3/register",
        [],
        Some(json.object(fields)),
      ))
      case status {
        200 ->
          promise.resolve(decode_registered(client, body))
        401 ->
          case next_auth_stage(body, token) {
            Ok(next) ->
              register_loop(client, username, password, token, Some(next), attempts + 1)
            Error(message) -> promise.resolve(Error(error.Unexpected(message)))
          }
        _ -> promise.resolve(Error(status_error(status, body)))
      }
    }
  }
}

fn decode_registered(client: Client, body: Dynamic) -> Result(Client, Error) {
  let decoder = {
    use user_id <- decode.field("user_id", decode.string)
    use access_token <- decode.field("access_token", decode.string)
    use device_id <- decode.optional_field("device_id", "", decode.string)
    decode.success(Client(..client, access_token:, user_id:, device_id:))
  }
  decode.run(body, decoder)
  |> result.replace_error(error.Unexpected(
    "Registration succeeded but the response had no access token "
    <> "(was inhibit_login set?)",
  ))
}

/// Decide which UIA stage to submit next from a 401 body. We satisfy the
/// registration-token flow: submit the token until it is marked completed,
/// then submit `m.login.dummy` to finish.
fn next_auth_stage(body: Dynamic, token: String) -> Result(Json, String) {
  let decoder = {
    use session <- decode.field("session", decode.string)
    use completed <- decode.optional_field("completed", [], decode.list(decode.string))
    decode.success(#(session, completed))
  }
  case decode.run(body, decoder) {
    Error(_) -> Error("Homeserver returned a 401 without a UIA session")
    Ok(#(session, completed)) ->
      case list.contains(completed, "m.login.registration_token") {
        False ->
          Ok(
            json.object([
              #("type", json.string("m.login.registration_token")),
              #("token", json.string(token)),
              #("session", json.string(session)),
            ]),
          )
        True ->
          Ok(
            json.object([
              #("type", json.string("m.login.dummy")),
              #("session", json.string(session)),
            ]),
          )
      }
  }
}

fn status_error(status: Int, body: Dynamic) -> Error {
  let decoder = {
    use code <- decode.optional_field("errcode", "M_UNKNOWN", decode.string)
    use message <- decode.optional_field("error", "", decode.string)
    decode.success(#(code, message))
  }
  case decode.run(body, decoder) {
    Ok(#(code, message)) -> error.Server(status, code, message)
    Error(_) -> error.Server(status, "M_UNKNOWN", "")
  }
}

/// Resume a previous session from a stored access token. The token is
/// verified (and the user ID discovered) via `/account/whoami`.
pub fn restore(
  homeserver homeserver: String,
  access_token access_token: String,
) -> Promise(Result(Client, Error)) {
  let client = Client(..api.anonymous(homeserver), access_token:)
  let decoder = {
    use user_id <- decode.field("user_id", decode.string)
    use device_id <- decode.optional_field("device_id", "", decode.string)
    decode.success(Client(..client, user_id:, device_id:))
  }
  api.expect(
    client,
    api.Get,
    "/_matrix/client/v3/account/whoami",
    [],
    None,
    decoder,
  )
}

/// Invalidate the access token.
pub fn logout(client: Client) -> Promise(Result(Nil, Error)) {
  post_unit(client, "/_matrix/client/v3/logout", json.object([]))
}

// --- Sending -----------------------------------------------------------

/// Send a plain-text message. Returns the new event's ID.
pub fn send_text(
  client: Client,
  room_id: String,
  body: String,
) -> Promise(Result(String, Error)) {
  send_message(client, room_id, [
    #("msgtype", json.string("m.text")),
    #("body", json.string(body)),
  ])
}

/// Send a text message with an HTML-formatted variant. `body` is the
/// plain-text fallback shown by clients that do not render HTML.
pub fn send_html(
  client: Client,
  room_id: String,
  body: String,
  html: String,
) -> Promise(Result(String, Error)) {
  send_message(client, room_id, [
    #("msgtype", json.string("m.text")),
    #("body", json.string(body)),
    #("format", json.string("org.matrix.custom.html")),
    #("formatted_body", json.string(html)),
  ])
}

/// Send an `m.room.message` with arbitrary content fields.
pub fn send_message(
  client: Client,
  room_id: String,
  content: List(#(String, Json)),
) -> Promise(Result(String, Error)) {
  send_event(client, room_id, "m.room.message", json.object(content))
}

/// Send any event type into a room. Returns the new event's ID.
pub fn send_event(
  client: Client,
  room_id: String,
  event_type: String,
  content: Json,
) -> Promise(Result(String, Error)) {
  let path =
    "/_matrix/client/v3/rooms/"
    <> encode(room_id)
    <> "/send/"
    <> encode(event_type)
    <> "/"
    <> api.transaction_id()
  api.expect(client, api.Put, path, [], Some(content), event_id_decoder())
}

/// Set a piece of room state, e.g. the room name:
/// `send_state(client, room_id, "m.room.name", "", json.object([#("name", json.string("Gleam"))]))`
pub fn send_state(
  client: Client,
  room_id: String,
  event_type: String,
  state_key: String,
  content: Json,
) -> Promise(Result(String, Error)) {
  let path =
    "/_matrix/client/v3/rooms/"
    <> encode(room_id)
    <> "/state/"
    <> encode(event_type)
    <> "/"
    <> encode(state_key)
  api.expect(client, api.Put, path, [], Some(content), event_id_decoder())
}

/// Redact (remove the content of) an event.
pub fn redact(
  client: Client,
  room_id: String,
  event_id: String,
  reason: Option(String),
) -> Promise(Result(String, Error)) {
  let path =
    "/_matrix/client/v3/rooms/"
    <> encode(room_id)
    <> "/redact/"
    <> encode(event_id)
    <> "/"
    <> api.transaction_id()
  let body = case reason {
    Some(reason) -> json.object([#("reason", json.string(reason))])
    None -> json.object([])
  }
  api.expect(client, api.Put, path, [], Some(body), event_id_decoder())
}

// --- Rooms -------------------------------------------------------------

pub type RoomPreset {
  /// Invite-only, members can see history from when they were invited.
  PrivateChat
  /// Invite-only, all members are given admin power. For direct messages.
  TrustedPrivateChat
  /// Anyone can join, history is world-readable.
  PublicChat
}

/// Create a room, returning its ID.
pub fn create_room(
  client: Client,
  name name: Option(String),
  preset preset: RoomPreset,
  invite invite: List(String),
) -> Promise(Result(String, Error)) {
  let preset = case preset {
    PrivateChat -> "private_chat"
    TrustedPrivateChat -> "trusted_private_chat"
    PublicChat -> "public_chat"
  }
  let body =
    [
      #("preset", json.string(preset)),
      #("invite", json.array(invite, json.string)),
    ]
    |> list.append(case name {
      Some(name) -> [#("name", json.string(name))]
      None -> []
    })
  api.expect(
    client,
    api.Post,
    "/_matrix/client/v3/createRoom",
    [],
    Some(json.object(body)),
    decode.at(["room_id"], decode.string),
  )
}

/// Join a room by ID or alias (`"#gleam:matrix.org"`). Returns the room ID.
pub fn join(
  client: Client,
  room_id_or_alias: String,
) -> Promise(Result(String, Error)) {
  api.expect(
    client,
    api.Post,
    "/_matrix/client/v3/join/" <> encode(room_id_or_alias),
    [],
    Some(json.object([])),
    decode.at(["room_id"], decode.string),
  )
}

pub fn leave(client: Client, room_id: String) -> Promise(Result(Nil, Error)) {
  post_unit(
    client,
    "/_matrix/client/v3/rooms/" <> encode(room_id) <> "/leave",
    json.object([]),
  )
}

/// Invite a user to a room.
pub fn invite(
  client: Client,
  room_id: String,
  user_id: String,
) -> Promise(Result(Nil, Error)) {
  post_unit(
    client,
    "/_matrix/client/v3/rooms/" <> encode(room_id) <> "/invite",
    json.object([#("user_id", json.string(user_id))]),
  )
}

/// IDs of all rooms the user is joined to.
pub fn joined_rooms(client: Client) -> Promise(Result(List(String), Error)) {
  api.expect(
    client,
    api.Get,
    "/_matrix/client/v3/joined_rooms",
    [],
    None,
    decode.at(["joined_rooms"], decode.list(decode.string)),
  )
}

// --- Reading -----------------------------------------------------------

/// A page of historical events, oldest last (they are returned in
/// reverse-chronological order).
pub type Messages {
  Messages(
    events: List(Event),
    /// Pass as `from` to fetch the next (older) page.
    /// `None` means the start of the room's history was reached.
    next: Option(String),
  )
}

/// Paginate backwards through a room's history. Pass `None` as `from` to
/// start from the current end of the timeline, or a `prev_batch` token
/// from a sync timeline to fill a gap.
pub fn messages(
  client: Client,
  room_id: String,
  from from: Option(String),
  limit limit: Int,
) -> Promise(Result(Messages, Error)) {
  let query = [
    #("dir", "b"),
    #("limit", int.to_string(limit)),
    ..case from {
      Some(token) -> [#("from", token)]
      None -> []
    }
  ]
  let decoder = {
    use events <- decode.field("chunk", decode.list(event.decoder()))
    use next <- decode.optional_field(
      "end",
      None,
      decode.optional(decode.string),
    )
    decode.success(Messages(events:, next:))
  }
  api.expect(
    client,
    api.Get,
    "/_matrix/client/v3/rooms/" <> encode(room_id) <> "/messages",
    query,
    None,
    decoder,
  )
}

/// The full current state of a room, as a list of state events. Fold them
/// with `matrix/room.apply_all` to get a `Room` snapshot.
pub fn state(
  client: Client,
  room_id: String,
) -> Promise(Result(List(Event), Error)) {
  api.expect(
    client,
    api.Get,
    "/_matrix/client/v3/rooms/" <> encode(room_id) <> "/state",
    [],
    None,
    decode.list(event.decoder()),
  )
}

// --- Presence in a room --------------------------------------------------

/// Show or clear the "user is typing..." indicator. When `typing` is true
/// the indicator lasts 30 seconds unless renewed.
pub fn set_typing(
  client: Client,
  room_id: String,
  typing: Bool,
) -> Promise(Result(Nil, Error)) {
  let path =
    "/_matrix/client/v3/rooms/"
    <> encode(room_id)
    <> "/typing/"
    <> encode(client.user_id)
  let body = case typing {
    True ->
      json.object([#("typing", json.bool(True)), #("timeout", json.int(30_000))])
    False -> json.object([#("typing", json.bool(False))])
  }
  api.expect(client, api.Put, path, [], Some(body), decode.success(Nil))
}

/// Send a public read receipt for an event, marking everything up to it
/// as read.
pub fn mark_read(
  client: Client,
  room_id: String,
  event_id: String,
) -> Promise(Result(Nil, Error)) {
  post_unit(
    client,
    "/_matrix/client/v3/rooms/"
      <> encode(room_id)
      <> "/receipt/m.read/"
      <> encode(event_id),
    json.object([]),
  )
}

// --- Profiles ----------------------------------------------------------

pub type Profile {
  Profile(display_name: Option(String), avatar: Option(String))
}

pub fn profile(
  client: Client,
  user_id: String,
) -> Promise(Result(Profile, Error)) {
  let decoder = {
    use display_name <- decode.optional_field(
      "displayname",
      None,
      decode.optional(decode.string),
    )
    use avatar <- decode.optional_field(
      "avatar_url",
      None,
      decode.optional(decode.string),
    )
    decode.success(Profile(display_name:, avatar:))
  }
  api.expect(
    client,
    api.Get,
    "/_matrix/client/v3/profile/" <> encode(user_id),
    [],
    None,
    decoder,
  )
}

pub fn set_display_name(
  client: Client,
  name: String,
) -> Promise(Result(Nil, Error)) {
  let path =
    "/_matrix/client/v3/profile/" <> encode(client.user_id) <> "/displayname"
  let body = json.object([#("displayname", json.string(name))])
  api.expect(client, api.Put, path, [], Some(body), decode.success(Nil))
}

/// Set the user's avatar to an `mxc://` URI (upload it first with `upload`).
pub fn set_avatar_url(
  client: Client,
  mxc_uri: String,
) -> Promise(Result(Nil, Error)) {
  let path =
    "/_matrix/client/v3/profile/" <> encode(client.user_id) <> "/avatar_url"
  let body = json.object([#("avatar_url", json.string(mxc_uri))])
  api.expect(client, api.Put, path, [], Some(body), decode.success(Nil))
}

// --- Media -------------------------------------------------------------

/// Upload bytes to the content repository, returning the `mxc://` URI.
/// `content_type` is the MIME type (e.g. `"image/png"`); `filename` is what
/// the server records for downloads.
pub fn upload(
  client: Client,
  content_type content_type: String,
  filename filename: String,
  data data: BitArray,
) -> Promise(Result(String, Error)) {
  use body <- promise.map_try(api.upload(
    client,
    "/_matrix/media/v3/upload",
    [#("filename", filename)],
    content_type,
    data,
  ))
  decode.run(body, decode.at(["content_uri"], decode.string))
  |> result.replace_error(error.Unexpected("Upload returned no content_uri"))
}

/// Download the bytes behind an `mxc://` URI via the authenticated media
/// endpoint (Matrix 1.11+).
pub fn download(
  client: Client,
  mxc_uri: String,
) -> Promise(Result(BitArray, Error)) {
  case parse_mxc(mxc_uri) {
    Ok(#(server, media_id)) ->
      api.download(
        client,
        "/_matrix/client/v1/media/download/"
          <> encode(server)
          <> "/"
          <> encode(media_id),
      )
    Error(_) ->
      promise.resolve(Error(error.Unexpected("Not an mxc:// URI: " <> mxc_uri)))
  }
}

/// Send a media message (`m.image`, `m.file`, `m.audio`, `m.video`) referring
/// to already-uploaded content. `info` holds the type-specific metadata
/// (`mimetype`, `size`, `w`/`h`, …). Returns the event ID.
pub fn send_media(
  client: Client,
  room_id room_id: String,
  msgtype msgtype: String,
  body body: String,
  url url: String,
  info info: List(#(String, Json)),
) -> Promise(Result(String, Error)) {
  send_message(client, room_id, [
    #("msgtype", json.string(msgtype)),
    #("body", json.string(body)),
    #("url", json.string(url)),
    #("info", json.object(info)),
  ])
}

/// Convenience for `m.file`: upload `data` then send it as a file message.
pub fn send_file(
  client: Client,
  room_id room_id: String,
  filename filename: String,
  content_type content_type: String,
  data data: BitArray,
) -> Promise(Result(String, Error)) {
  use mxc <- promise.try_await(upload(client, content_type, filename, data))
  send_media(client, room_id, "m.file", filename, mxc, [
    #("mimetype", json.string(content_type)),
    #("size", json.int(bit_array.byte_size(data))),
  ])
}

/// Convenience for `m.image`: upload `data` then send it as an image message.
pub fn send_image(
  client: Client,
  room_id room_id: String,
  filename filename: String,
  content_type content_type: String,
  width width: Int,
  height height: Int,
  data data: BitArray,
) -> Promise(Result(String, Error)) {
  use mxc <- promise.try_await(upload(client, content_type, filename, data))
  send_media(client, room_id, "m.image", filename, mxc, [
    #("mimetype", json.string(content_type)),
    #("size", json.int(bit_array.byte_size(data))),
    #("w", json.int(width)),
    #("h", json.int(height)),
  ])
}

// --- Room management ---------------------------------------------------

/// Set the room's name (`m.room.name` state event).
pub fn set_room_name(
  client: Client,
  room_id: String,
  name: String,
) -> Promise(Result(String, Error)) {
  send_state(
    client,
    room_id,
    "m.room.name",
    "",
    json.object([#("name", json.string(name))]),
  )
}

/// Set the room's topic (`m.room.topic` state event).
pub fn set_room_topic(
  client: Client,
  room_id: String,
  topic: String,
) -> Promise(Result(String, Error)) {
  send_state(
    client,
    room_id,
    "m.room.topic",
    "",
    json.object([#("topic", json.string(topic))]),
  )
}

/// Set the room's avatar to an `mxc://` URI (`m.room.avatar` state event).
pub fn set_room_avatar(
  client: Client,
  room_id: String,
  mxc_uri: String,
) -> Promise(Result(String, Error)) {
  send_state(
    client,
    room_id,
    "m.room.avatar",
    "",
    json.object([#("url", json.string(mxc_uri))]),
  )
}

/// Remove a user from a room. They may rejoin if it is not invite-only.
pub fn kick(
  client: Client,
  room_id: String,
  user_id: String,
  reason: Option(String),
) -> Promise(Result(Nil, Error)) {
  membership_action(client, room_id, "kick", user_id, reason)
}

/// Ban a user from a room, removing them and preventing rejoin.
pub fn ban(
  client: Client,
  room_id: String,
  user_id: String,
  reason: Option(String),
) -> Promise(Result(Nil, Error)) {
  membership_action(client, room_id, "ban", user_id, reason)
}

/// Lift a ban, allowing the user to be invited or to join again.
pub fn unban(
  client: Client,
  room_id: String,
  user_id: String,
) -> Promise(Result(Nil, Error)) {
  membership_action(client, room_id, "unban", user_id, None)
}

fn membership_action(
  client: Client,
  room_id: String,
  action: String,
  user_id: String,
  reason: Option(String),
) -> Promise(Result(Nil, Error)) {
  let fields = [
    #("user_id", json.string(user_id)),
    ..case reason {
      Some(reason) -> [#("reason", json.string(reason))]
      None -> []
    }
  ]
  post_unit(
    client,
    "/_matrix/client/v3/rooms/" <> encode(room_id) <> "/" <> action,
    json.object(fields),
  )
}

// --- Helpers -----------------------------------------------------------

/// Split an `mxc://server/media_id` URI into `#(server, media_id)`.
fn parse_mxc(uri: String) -> Result(#(String, String), Nil) {
  case uri {
    "mxc://" <> rest ->
      case string.split_once(rest, "/") {
        Ok(#(server, media_id)) -> Ok(#(server, media_id))
        Error(_) -> Error(Nil)
      }
    _ -> Error(Nil)
  }
}

fn event_id_decoder() -> Decoder(String) {
  decode.at(["event_id"], decode.string)
}

fn post_unit(
  client: Client,
  path: String,
  body: Json,
) -> Promise(Result(Nil, Error)) {
  api.expect(client, api.Post, path, [], Some(body), decode.success(Nil))
}
