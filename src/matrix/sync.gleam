//// The `/sync` long-polling loop: how a Matrix client receives events.
////
//// Call `once` for a single batch, or `stream` to long-poll forever with
//// automatic retry on network errors and rate limits.

import gleam/dict.{type Dict}
import gleam/dynamic/decode.{type Decoder}
import gleam/int
import gleam/javascript/promise.{type Promise}
import gleam/option.{type Option, None, Some}
import matrix/api.{type Client}
import matrix/error.{type Error}
import matrix/event.{type Event}

/// One batch of updates from the homeserver.
pub type Sync {
  Sync(
    /// Token to pass as `since` to receive the next batch.
    next_batch: String,
    /// Updates for each room the user is joined to, keyed by room ID.
    joined: Dict(String, JoinedRoom),
    /// Rooms the user has been invited to, keyed by room ID. The events
    /// are the stripped invite state (room name, who invited you...).
    invited: Dict(String, List(Event)),
    /// IDs of rooms the user has left or been removed from.
    left: List(String),
    /// Global account data events, e.g. `m.direct`.
    account_data: List(Event),
    presence: List(Event),
    to_device: List(Event),
  )
}

pub type JoinedRoom {
  JoinedRoom(
    /// State delta since the last sync, to be applied *before* the timeline.
    state: List(Event),
    timeline: Timeline,
    /// Typing notifications and read receipts.
    ephemeral: List(Event),
    /// Per-room account data, e.g. `m.fully_read`.
    account_data: List(Event),
    notification_count: Int,
    highlight_count: Int,
  )
}

pub type Timeline {
  Timeline(
    events: List(Event),
    /// True when there is a gap: more events exist between the previous
    /// sync and these. Fetch them with `matrix.messages` from `prev_batch`.
    limited: Bool,
    prev_batch: Option(String),
  )
}

/// Fetch a single sync batch. Pass `None` as `since` on the first call to
/// get the initial snapshot, then the previous `next_batch` afterwards.
/// `timeout_ms` is how long the homeserver may hold the request open
/// waiting for new events.
pub fn once(
  client: Client,
  since since: Option(String),
  timeout_ms timeout_ms: Int,
) -> Promise(Result(Sync, Error)) {
  let query = [
    #("timeout", int.to_string(timeout_ms)),
    ..case since {
      Some(token) -> [#("since", token)]
      None -> []
    }
  ]
  api.expect(client, api.Get, "/_matrix/client/v3/sync", query, None, decoder())
}

/// Returned by a `stream` handler to control the loop.
pub type Next {
  Continue
  Stop
}

/// Long-poll `/sync` forever, calling `handler` with each batch.
///
/// Network errors are retried with exponential backoff (1s doubling up to
/// 30s) and rate limits are waited out, so a flaky connection does not
/// kill the loop. The promise resolves `Ok(Nil)` when the handler returns
/// `Stop`, or with the error on an unrecoverable server response (such as
/// the access token being revoked).
pub fn stream(
  client: Client,
  since since: Option(String),
  handler handler: fn(Sync) -> Next,
) -> Promise(Result(Nil, Error)) {
  loop(client, since, handler, 0)
}

fn loop(
  client: Client,
  since: Option(String),
  handler: fn(Sync) -> Next,
  failures: Int,
) -> Promise(Result(Nil, Error)) {
  use outcome <- promise.await(once(client, since:, timeout_ms: 30_000))
  case outcome {
    Ok(sync) ->
      case handler(sync) {
        Continue -> loop(client, Some(sync.next_batch), handler, 0)
        Stop -> promise.resolve(Ok(Nil))
      }
    Error(error.Network(_)) -> {
      use _ <- promise.await(promise.wait(backoff(failures)))
      loop(client, since, handler, failures + 1)
    }
    Error(error.RateLimited(retry_after_ms)) -> {
      use _ <- promise.await(promise.wait(retry_after_ms))
      loop(client, since, handler, failures)
    }
    Error(other) -> promise.resolve(Error(other))
  }
}

fn backoff(failures: Int) -> Int {
  // Cap the shift first: on the JavaScript target `1 << n` is a 32-bit
  // operation, so an unbounded `failures` would overflow to a negative
  // (hence near-zero) delay and turn this into a hot retry loop. By 5
  // failures we are already at the 30s ceiling anyway.
  int.min(1000 * int.bitwise_shift_left(1, int.min(failures, 5)), 30_000)
}

/// Decoder for the `/sync` response body. Exposed for tests and for
/// anyone persisting raw sync responses.
pub fn decoder() -> Decoder(Sync) {
  let empty_rooms = #(dict.new(), dict.new(), [])
  use next_batch <- decode.field("next_batch", decode.string)
  use rooms <- decode.optional_field("rooms", empty_rooms, rooms_decoder())
  use account_data <- decode.optional_field("account_data", [], events_decoder())
  use presence <- decode.optional_field("presence", [], events_decoder())
  use to_device <- decode.optional_field("to_device", [], events_decoder())
  let #(joined, invited, left) = rooms
  decode.success(Sync(
    next_batch:,
    joined:,
    invited:,
    left:,
    account_data:,
    presence:,
    to_device:,
  ))
}

fn rooms_decoder() -> Decoder(
  #(Dict(String, JoinedRoom), Dict(String, List(Event)), List(String)),
) {
  use joined <- decode.optional_field(
    "join",
    dict.new(),
    decode.dict(decode.string, joined_room_decoder()),
  )
  use invited <- decode.optional_field(
    "invite",
    dict.new(),
    decode.dict(decode.string, decode.at(["invite_state"], events_decoder())),
  )
  use left <- decode.optional_field(
    "leave",
    dict.new(),
    decode.dict(decode.string, decode.success(Nil)),
  )
  decode.success(#(joined, invited, dict.keys(left)))
}

fn joined_room_decoder() -> Decoder(JoinedRoom) {
  use state <- decode.optional_field("state", [], events_decoder())
  use timeline <- decode.optional_field(
    "timeline",
    Timeline([], False, None),
    timeline_decoder(),
  )
  use ephemeral <- decode.optional_field("ephemeral", [], events_decoder())
  use account_data <- decode.optional_field("account_data", [], events_decoder())
  use counts <- decode.optional_field(
    "unread_notifications",
    #(0, 0),
    counts_decoder(),
  )
  let #(notification_count, highlight_count) = counts
  decode.success(JoinedRoom(
    state:,
    timeline:,
    ephemeral:,
    account_data:,
    notification_count:,
    highlight_count:,
  ))
}

fn timeline_decoder() -> Decoder(Timeline) {
  use events <- decode.optional_field("events", [], decode.list(event.decoder()))
  use limited <- decode.optional_field("limited", False, decode.bool)
  use prev_batch <- decode.optional_field(
    "prev_batch",
    None,
    decode.optional(decode.string),
  )
  decode.success(Timeline(events:, limited:, prev_batch:))
}

fn counts_decoder() -> Decoder(#(Int, Int)) {
  use notifications <- decode.optional_field("notification_count", 0, decode.int)
  use highlights <- decode.optional_field("highlight_count", 0, decode.int)
  decode.success(#(notifications, highlights))
}

/// Decodes `{"events": [...]}` containers, tolerating their absence.
fn events_decoder() -> Decoder(List(Event)) {
  use events <- decode.optional_field(
    "events",
    [],
    decode.list(event.decoder()),
  )
  decode.success(events)
}
