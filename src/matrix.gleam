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

/// Which way to page through a room's timeline.
pub type Direction {
  /// Older events first (the usual "scroll up" / load-history direction).
  Backward
  /// Newer events (page forward from a known point toward the present).
  Forward
}

/// Paginate a room's timeline. For `Backward`, pass `None` as `from` to start
/// from the current end of the timeline, or a `prev_batch` token from a sync
/// timeline to fill a gap; continue with the returned `next`.
pub fn messages(
  client: Client,
  room_id: String,
  direction direction: Direction,
  from from: Option(String),
  limit limit: Int,
) -> Promise(Result(Messages, Error)) {
  let dir = case direction {
    Backward -> "b"
    Forward -> "f"
  }
  let query = [
    #("dir", dir),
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

// --- Reactions, replies, edits -----------------------------------------
// These are ordinary events with an `m.relates_to`; the helpers just build
// the right content so callers don't have to remember the shapes.

/// React to an event with an emoji (`m.reaction` / `m.annotation`).
pub fn send_reaction(
  client: Client,
  room_id: String,
  target_event_id: String,
  key: String,
) -> Promise(Result(String, Error)) {
  send_event(
    client,
    room_id,
    "m.reaction",
    json.object([
      #(
        "m.relates_to",
        json.object([
          #("rel_type", json.string("m.annotation")),
          #("event_id", json.string(target_event_id)),
          #("key", json.string(key)),
        ]),
      ),
    ]),
  )
}

/// Send a plain-text reply to another event (`m.in_reply_to`).
pub fn send_reply(
  client: Client,
  room_id: String,
  target_event_id: String,
  body: String,
) -> Promise(Result(String, Error)) {
  send_message(client, room_id, [
    #("msgtype", json.string("m.text")),
    #("body", json.string(body)),
    #(
      "m.relates_to",
      json.object([
        #(
          "m.in_reply_to",
          json.object([#("event_id", json.string(target_event_id))]),
        ),
      ]),
    ),
  ])
}

/// Edit a previous text message in place (`m.replace`). Clients show the
/// `m.new_content`; the top-level body is the `* fallback` for older clients.
pub fn edit_text(
  client: Client,
  room_id: String,
  target_event_id: String,
  new_body: String,
) -> Promise(Result(String, Error)) {
  let new_content =
    json.object([
      #("msgtype", json.string("m.text")),
      #("body", json.string(new_body)),
    ])
  send_message(client, room_id, [
    #("msgtype", json.string("m.text")),
    #("body", json.string("* " <> new_body)),
    #("m.new_content", new_content),
    #(
      "m.relates_to",
      json.object([
        #("rel_type", json.string("m.replace")),
        #("event_id", json.string(target_event_id)),
      ]),
    ),
  ])
}

// --- Relations & context -----------------------------------------------

/// A page of events related to a target event (reactions, edits, thread
/// replies). Paginate with the tokens, as for `messages`.
pub type Relations {
  Relations(
    events: List(Event),
    next_batch: Option(String),
    prev_batch: Option(String),
  )
}

/// Fetch events that relate to `event_id`. Pass `Some("m.annotation")` etc.
/// to filter to one relation type, or `None` for all.
pub fn relations(
  client: Client,
  room_id room_id: String,
  event_id event_id: String,
  rel_type rel_type: Option(String),
  from from: Option(String),
  limit limit: Int,
) -> Promise(Result(Relations, Error)) {
  let suffix = case rel_type {
    Some(rel) -> "/" <> encode(rel)
    None -> ""
  }
  let query = [
    #("limit", int.to_string(limit)),
    ..case from {
      Some(token) -> [#("from", token)]
      None -> []
    }
  ]
  let decoder = {
    use events <- decode.field("chunk", decode.list(event.decoder()))
    use next <- decode.optional_field(
      "next_batch",
      None,
      decode.optional(decode.string),
    )
    use prev <- decode.optional_field(
      "prev_batch",
      None,
      decode.optional(decode.string),
    )
    decode.success(Relations(events:, next_batch: next, prev_batch: prev))
  }
  api.expect(
    client,
    api.Get,
    "/_matrix/client/v1/rooms/"
      <> encode(room_id)
      <> "/relations/"
      <> encode(event_id)
      <> suffix,
    query,
    None,
    decoder,
  )
}

/// The events surrounding a single event, plus the room state at that point.
pub type Context {
  Context(
    event: Option(Event),
    before: List(Event),
    after: List(Event),
    state: List(Event),
    start: Option(String),
    end: Option(String),
  )
}

/// Fetch the events before and after `event_id` (e.g. to jump to a search
/// result or permalink and show surrounding context).
pub fn context(
  client: Client,
  room_id room_id: String,
  event_id event_id: String,
  limit limit: Int,
) -> Promise(Result(Context, Error)) {
  let decoder = {
    use event <- decode.optional_field(
      "event",
      None,
      decode.optional(event.decoder()),
    )
    use before <- decode.optional_field(
      "events_before",
      [],
      decode.list(event.decoder()),
    )
    use after <- decode.optional_field(
      "events_after",
      [],
      decode.list(event.decoder()),
    )
    use state <- decode.optional_field(
      "state",
      [],
      decode.list(event.decoder()),
    )
    use start <- decode.optional_field(
      "start",
      None,
      decode.optional(decode.string),
    )
    use end <- decode.optional_field(
      "end",
      None,
      decode.optional(decode.string),
    )
    decode.success(Context(event:, before:, after:, state:, start:, end:))
  }
  api.expect(
    client,
    api.Get,
    "/_matrix/client/v3/rooms/"
      <> encode(room_id)
      <> "/context/"
      <> encode(event_id),
    [#("limit", int.to_string(limit))],
    None,
    decoder,
  )
}

// --- Account data ------------------------------------------------------

/// Read a global account-data event (e.g. `m.direct`, `m.push_rules`).
pub fn account_data(
  client: Client,
  event_type: String,
) -> Promise(Result(Dynamic, Error)) {
  api.request(
    client,
    api.Get,
    "/_matrix/client/v3/user/"
      <> encode(client.user_id)
      <> "/account_data/"
      <> encode(event_type),
    [],
    None,
  )
}

/// Write a global account-data event.
pub fn set_account_data(
  client: Client,
  event_type: String,
  content: Json,
) -> Promise(Result(Nil, Error)) {
  api.expect(
    client,
    api.Put,
    "/_matrix/client/v3/user/"
      <> encode(client.user_id)
      <> "/account_data/"
      <> encode(event_type),
    [],
    Some(content),
    decode.success(Nil),
  )
}

/// Read room-scoped account data (e.g. `m.fully_read`, `m.tag`).
pub fn room_account_data(
  client: Client,
  room_id: String,
  event_type: String,
) -> Promise(Result(Dynamic, Error)) {
  api.request(
    client,
    api.Get,
    "/_matrix/client/v3/user/"
      <> encode(client.user_id)
      <> "/rooms/"
      <> encode(room_id)
      <> "/account_data/"
      <> encode(event_type),
    [],
    None,
  )
}

/// Write room-scoped account data.
pub fn set_room_account_data(
  client: Client,
  room_id: String,
  event_type: String,
  content: Json,
) -> Promise(Result(Nil, Error)) {
  api.expect(
    client,
    api.Put,
    "/_matrix/client/v3/user/"
      <> encode(client.user_id)
      <> "/rooms/"
      <> encode(room_id)
      <> "/account_data/"
      <> encode(event_type),
    [],
    Some(content),
    decode.success(Nil),
  )
}

// --- Spaces / room directory -------------------------------------------

/// One room in a space hierarchy.
pub type HierarchyRoom {
  HierarchyRoom(
    room_id: String,
    name: Option(String),
    topic: Option(String),
    canonical_alias: Option(String),
    num_joined_members: Int,
    room_type: Option(String),
  )
}

pub type Hierarchy {
  Hierarchy(rooms: List(HierarchyRoom), next_batch: Option(String))
}

/// Walk a space's child rooms (`GET /rooms/{roomId}/hierarchy`).
pub fn hierarchy(
  client: Client,
  space_id space_id: String,
  from from: Option(String),
  limit limit: Int,
) -> Promise(Result(Hierarchy, Error)) {
  let query = [
    #("limit", int.to_string(limit)),
    ..case from {
      Some(token) -> [#("from", token)]
      None -> []
    }
  ]
  let room_decoder = {
    use room_id <- decode.field("room_id", decode.string)
    use name <- decode.optional_field(
      "name",
      None,
      decode.optional(decode.string),
    )
    use topic <- decode.optional_field(
      "topic",
      None,
      decode.optional(decode.string),
    )
    use alias <- decode.optional_field(
      "canonical_alias",
      None,
      decode.optional(decode.string),
    )
    use members <- decode.optional_field("num_joined_members", 0, decode.int)
    use room_type <- decode.optional_field(
      "room_type",
      None,
      decode.optional(decode.string),
    )
    decode.success(HierarchyRoom(
      room_id:,
      name:,
      topic:,
      canonical_alias: alias,
      num_joined_members: members,
      room_type:,
    ))
  }
  let decoder = {
    use rooms <- decode.field("rooms", decode.list(room_decoder))
    use next <- decode.optional_field(
      "next_batch",
      None,
      decode.optional(decode.string),
    )
    decode.success(Hierarchy(rooms:, next_batch: next))
  }
  api.expect(
    client,
    api.Get,
    "/_matrix/client/v1/rooms/" <> encode(space_id) <> "/hierarchy",
    query,
    None,
    decoder,
  )
}

/// Resolve a room alias (`#room:server`) to its room ID and candidate
/// servers.
pub fn resolve_alias(
  client: Client,
  alias: String,
) -> Promise(Result(#(String, List(String)), Error)) {
  let decoder = {
    use room_id <- decode.field("room_id", decode.string)
    use servers <- decode.optional_field(
      "servers",
      [],
      decode.list(decode.string),
    )
    decode.success(#(room_id, servers))
  }
  api.expect(
    client,
    api.Get,
    "/_matrix/client/v3/directory/room/" <> encode(alias),
    [],
    None,
    decoder,
  )
}

// --- Membership extras -------------------------------------------------

/// Knock on a room to request an invite (`POST /knock/{roomIdOrAlias}`).
pub fn knock(
  client: Client,
  room_id_or_alias: String,
  reason: Option(String),
) -> Promise(Result(String, Error)) {
  let body = case reason {
    Some(reason) -> json.object([#("reason", json.string(reason))])
    None -> json.object([])
  }
  api.expect(
    client,
    api.Post,
    "/_matrix/client/v3/knock/" <> encode(room_id_or_alias),
    [],
    Some(body),
    decode.at(["room_id"], decode.string),
  )
}

/// Forget a room you have left, so it no longer appears for your account.
pub fn forget(client: Client, room_id: String) -> Promise(Result(Nil, Error)) {
  post_unit(
    client,
    "/_matrix/client/v3/rooms/" <> encode(room_id) <> "/forget",
    json.object([]),
  )
}

// --- Server & account discovery ----------------------------------------

/// The login flows a homeserver supports, e.g. `["m.login.password"]`.
pub fn login_flows(homeserver: String) -> Promise(Result(List(String), Error)) {
  api.expect(
    api.anonymous(homeserver),
    api.Get,
    "/_matrix/client/v3/login",
    [],
    None,
    decode.at(
      ["flows"],
      decode.list(decode.at(["type"], decode.string)),
    ),
  )
}

/// The server's advertised capabilities (`GET /capabilities`), as raw JSON.
pub fn capabilities(client: Client) -> Promise(Result(Dynamic, Error)) {
  api.request(client, api.Get, "/_matrix/client/v3/capabilities", [], None)
  |> map_field("capabilities")
}

/// Media repository limits (`GET /_matrix/client/v1/media/config`), as JSON.
pub fn media_config(client: Client) -> Promise(Result(Dynamic, Error)) {
  api.request(client, api.Get, "/_matrix/client/v1/media/config", [], None)
}

// --- Devices -----------------------------------------------------------

pub type Device {
  Device(
    device_id: String,
    display_name: Option(String),
    last_seen_ip: Option(String),
    last_seen_ts: Option(Int),
  )
}

/// List the account's devices (`GET /devices`).
pub fn devices(client: Client) -> Promise(Result(List(Device), Error)) {
  let device_decoder = {
    use device_id <- decode.field("device_id", decode.string)
    use display_name <- decode.optional_field(
      "display_name",
      None,
      decode.optional(decode.string),
    )
    use ip <- decode.optional_field(
      "last_seen_ip",
      None,
      decode.optional(decode.string),
    )
    use ts <- decode.optional_field(
      "last_seen_ts",
      None,
      decode.optional(decode.int),
    )
    decode.success(Device(device_id:, display_name:, last_seen_ip: ip, last_seen_ts: ts))
  }
  api.expect(
    client,
    api.Get,
    "/_matrix/client/v3/devices",
    [],
    None,
    decode.at(["devices"], decode.list(device_decoder)),
  )
}

/// Delete devices (`POST /delete_devices`). Deleting usually requires
/// User-Interactive Authentication: pass the `auth` dict on a second call
/// after the first returns a 401 with a `session` (see `register_with_token`
/// for the UIA pattern).
pub fn delete_devices(
  client: Client,
  device_ids: List(String),
  auth: Option(Json),
) -> Promise(Result(Nil, Error)) {
  let fields = [
    #("devices", json.array(device_ids, json.string)),
    ..case auth {
      Some(auth) -> [#("auth", auth)]
      None -> []
    }
  ]
  post_unit(client, "/_matrix/client/v3/delete_devices", json.object(fields))
}

// --- Push notifications ------------------------------------------------

/// The account's push rules (`GET /pushrules/`), as raw JSON.
pub fn push_rules(client: Client) -> Promise(Result(Dynamic, Error)) {
  api.request(client, api.Get, "/_matrix/client/v3/pushrules/", [], None)
}

/// Register or update a pusher (`POST /pushers/set`). `pusher` is the full
/// pusher object (`app_id`, `pushkey`, `kind`, `data`, …).
pub fn set_pusher(
  client: Client,
  pusher: Json,
) -> Promise(Result(Nil, Error)) {
  post_unit(client, "/_matrix/client/v3/pushers/set", pusher)
}

// --- Search ------------------------------------------------------------

/// One hit from a full-text search: the matching event plus surrounding
/// context, and its relevance rank.
pub type SearchResult {
  SearchResult(
    rank: Float,
    event: Event,
    before: List(Event),
    after: List(Event),
  )
}

/// A page of search results.
pub type Search {
  Search(
    count: Int,
    results: List(SearchResult),
    highlights: List(String),
    next_batch: Option(String),
  )
}

/// Full-text search of message content across the user's rooms
/// (`POST /search`). `keys` defaults to `["content.body"]`; `order_by` is
/// `"recent"` or `"rank"`. `context` controls how many events around each
/// hit are returned. Paginate by passing `next_batch` as `from`.
///
/// Note: homeservers cannot search inside end-to-end-encrypted rooms (they
/// only hold ciphertext); for those, search locally over synced events.
pub fn search(
  client: Client,
  term term: String,
  order_by order_by: String,
  context context: Int,
  from from: Option(String),
) -> Promise(Result(Search, Error)) {
  let query = case from {
    Some(token) -> [#("next_batch", token)]
    None -> []
  }
  let room_events =
    json.object([
      #("search_term", json.string(term)),
      #("keys", json.array(["content.body"], json.string)),
      #("order_by", json.string(order_by)),
      #(
        "event_context",
        json.object([
          #("before_limit", json.int(context)),
          #("after_limit", json.int(context)),
        ]),
      ),
    ])
  let body =
    json.object([
      #(
        "search_categories",
        json.object([#("room_events", room_events)]),
      ),
    ])
  api.expect(
    client,
    api.Post,
    "/_matrix/client/v3/search",
    query,
    Some(body),
    search_decoder(),
  )
}

fn search_decoder() -> Decoder(Search) {
  let context_decoder = {
    use before <- decode.optional_field(
      "events_before",
      [],
      decode.list(event.decoder()),
    )
    use after <- decode.optional_field(
      "events_after",
      [],
      decode.list(event.decoder()),
    )
    decode.success(#(before, after))
  }
  let result_decoder = {
    use rank <- decode.optional_field("rank", 0.0, decode.float)
    use ev <- decode.field("result", event.decoder())
    use ctx <- decode.optional_field("context", #([], []), context_decoder)
    let #(before, after) = ctx
    decode.success(SearchResult(rank:, event: ev, before:, after:))
  }
  let room_events = {
    use count <- decode.optional_field("count", 0, decode.int)
    use results <- decode.optional_field(
      "results",
      [],
      decode.list(result_decoder),
    )
    use highlights <- decode.optional_field(
      "highlights",
      [],
      decode.list(decode.string),
    )
    use next <- decode.optional_field(
      "next_batch",
      None,
      decode.optional(decode.string),
    )
    decode.success(Search(count:, results:, highlights:, next_batch: next))
  }
  decode.at(["search_categories", "room_events"], room_events)
}

// --- Helpers -----------------------------------------------------------

fn map_field(
  result: Promise(Result(Dynamic, Error)),
  field: String,
) -> Promise(Result(Dynamic, Error)) {
  use value <- promise.map_try(result)
  decode.run(value, decode.at([field], decode.dynamic))
  |> result.replace_error(error.Unexpected("missing field: " <> field))
}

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
