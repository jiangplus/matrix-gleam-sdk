//// Matrix events: the universal unit of data in the protocol. Messages,
//// room state, typing notifications and account data are all events.
////
//// `content` is kept as `Dynamic` so unknown event types pass through
//// untouched. Use the helpers below for common types, or run your own
//// `gleam/dynamic/decode` decoder over it.

import gleam/dynamic.{type Dynamic}
import gleam/dynamic/decode.{type Decoder}
import gleam/option.{type Option, None}
import gleam/result

pub type Event {
  Event(
    /// e.g. `"m.room.message"`, `"m.room.member"`, `"m.typing"`.
    event_type: String,
    /// Absent on ephemeral and account-data events.
    id: Option(String),
    sender: Option(String),
    /// Present exactly when this is a state event. For `m.room.member`
    /// it is the affected user's ID.
    state_key: Option(String),
    /// Milliseconds since the UNIX epoch, as stamped by the origin server.
    timestamp: Option(Int),
    content: Dynamic,
  )
}

pub fn decoder() -> Decoder(Event) {
  use event_type <- decode.field("type", decode.string)
  use id <- decode.optional_field("event_id", None, decode.optional(decode.string))
  use sender <- decode.optional_field("sender", None, decode.optional(decode.string))
  use state_key <- decode.optional_field(
    "state_key",
    None,
    decode.optional(decode.string),
  )
  use timestamp <- decode.optional_field(
    "origin_server_ts",
    None,
    decode.optional(decode.int),
  )
  use content <- decode.field("content", decode.dynamic)
  decode.success(Event(event_type:, id:, sender:, state_key:, timestamp:, content:))
}

/// The content of an `m.room.message` event.
pub type Message {
  Message(
    /// e.g. `"m.text"`, `"m.image"`, `"m.notice"`.
    msgtype: String,
    /// Plain-text body. For media messages this is the file name.
    body: String,
    /// HTML body, present when `format` is `org.matrix.custom.html`.
    formatted_body: Option(String),
  )
}

/// Read an event as an `m.room.message`. Fails for any other event type
/// or if the content is malformed (e.g. redacted).
pub fn message(event: Event) -> Result(Message, Nil) {
  case event.event_type {
    "m.room.message" -> {
      let decoder = {
        use msgtype <- decode.field("msgtype", decode.string)
        use body <- decode.field("body", decode.string)
        use formatted_body <- decode.optional_field(
          "formatted_body",
          None,
          decode.optional(decode.string),
        )
        decode.success(Message(msgtype:, body:, formatted_body:))
      }
      decode.run(event.content, decoder) |> result.replace_error(Nil)
    }
    _ -> Error(Nil)
  }
}

/// The plain-text body, if this event is an `m.room.message`.
pub fn text(event: Event) -> Result(String, Nil) {
  message(event) |> result.map(fn(message) { message.body })
}

/// Read a top-level string field out of the event content, e.g.
/// `content_string(event, "name")` for an `m.room.name` event.
pub fn content_string(event: Event, field: String) -> Result(String, Nil) {
  decode.run(event.content, decode.at([field], decode.string))
  |> result.replace_error(Nil)
}
