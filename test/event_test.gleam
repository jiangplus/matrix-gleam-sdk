//// Decoding of the `Event` type and its content helpers across the event
//// shapes a client actually sees.

import gleam/json
import gleam/option.{None, Some}
import matrix/event

fn decode(text: String) -> event.Event {
  let assert Ok(ev) = json.parse(text, event.decoder())
  ev
}

pub fn decode_full_message_test() {
  let ev =
    decode(
      "{\"type\":\"m.room.message\",\"event_id\":\"$1\",\"sender\":\"@a:x\","
      <> "\"origin_server_ts\":1700000000000,\"content\":"
      <> "{\"msgtype\":\"m.text\",\"body\":\"hello\"}}",
    )
  assert ev.event_type == "m.room.message"
  assert ev.id == Some("$1")
  assert ev.sender == Some("@a:x")
  assert ev.state_key == None
  assert ev.timestamp == Some(1_700_000_000_000)
  assert event.text(ev) == Ok("hello")
}

pub fn decode_minimal_event_test() {
  // Ephemeral events (typing, receipts) have only type + content.
  let ev = decode("{\"type\":\"m.typing\",\"content\":{\"user_ids\":[\"@a:x\"]}}")
  assert ev.event_type == "m.typing"
  assert ev.id == None
  assert ev.sender == None
  assert ev.timestamp == None
}

pub fn message_helper_formatted_body_test() {
  let ev =
    decode(
      "{\"type\":\"m.room.message\",\"content\":{\"msgtype\":\"m.text\","
      <> "\"body\":\"hi\",\"format\":\"org.matrix.custom.html\","
      <> "\"formatted_body\":\"<b>hi</b>\"}}",
    )
  let assert Ok(message) = event.message(ev)
  assert message.msgtype == "m.text"
  assert message.body == "hi"
  assert message.formatted_body == Some("<b>hi</b>")
}

pub fn text_on_non_message_fails_test() {
  let ev =
    decode(
      "{\"type\":\"m.room.member\",\"state_key\":\"@a:x\","
      <> "\"content\":{\"membership\":\"join\"}}",
    )
  assert event.text(ev) == Error(Nil)
  assert event.message(ev) == Error(Nil)
  // But it is a state event with a populated state_key.
  assert ev.state_key == Some("@a:x")
}

pub fn content_string_test() {
  let ev =
    decode("{\"type\":\"m.room.name\",\"state_key\":\"\",\"content\":{\"name\":\"Room\"}}")
  assert event.content_string(ev, "name") == Ok("Room")
  assert event.content_string(ev, "missing") == Error(Nil)
}

pub fn image_message_is_not_text_test() {
  // Media messages: body is the filename; there is no decodable plain text
  // beyond it, but message() still parses (msgtype m.image).
  let ev =
    decode(
      "{\"type\":\"m.room.message\",\"content\":{\"msgtype\":\"m.image\","
      <> "\"body\":\"pic.png\",\"url\":\"mxc://x/abc\"}}",
    )
  let assert Ok(message) = event.message(ev)
  assert message.msgtype == "m.image"
  assert message.body == "pic.png"
  assert message.formatted_body == None
}

pub fn redacted_message_content_test() {
  // A redacted m.room.message has empty content -> not a valid Message.
  let ev = decode("{\"type\":\"m.room.message\",\"content\":{}}")
  assert event.message(ev) == Error(Nil)
}
