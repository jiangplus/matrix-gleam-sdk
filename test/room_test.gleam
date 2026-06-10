//// Folding state events into a `Room` snapshot — last-write-wins per
//// `(type, state_key)`, membership tracking, and ignoring non-state events.

import gleam/dict
import gleam/json
import gleam/list
import gleam/option.{None, Some}
import gleam/order
import gleam/string
import matrix/event
import matrix/room

fn ev(text: String) -> event.Event {
  let assert Ok(e) = json.parse(text, event.decoder())
  e
}

fn name(value: String) -> event.Event {
  ev("{\"type\":\"m.room.name\",\"state_key\":\"\",\"content\":{\"name\":\"" <> value <> "\"}}")
}

fn member(user: String, membership: String) -> event.Event {
  ev(
    "{\"type\":\"m.room.member\",\"state_key\":\"" <> user <> "\",\"content\":{\"membership\":\""
    <> membership
    <> "\"}}",
  )
}

pub fn apply_name_topic_avatar_test() {
  let snapshot =
    room.new("!r")
    |> room.apply_all([
      name("My Room"),
      ev("{\"type\":\"m.room.topic\",\"state_key\":\"\",\"content\":{\"topic\":\"about\"}}"),
      ev("{\"type\":\"m.room.avatar\",\"state_key\":\"\",\"content\":{\"url\":\"mxc://x/a\"}}"),
    ])
  assert snapshot.name == Some("My Room")
  assert snapshot.topic == Some("about")
  assert snapshot.avatar == Some("mxc://x/a")
}

pub fn last_write_wins_test() {
  let snapshot =
    room.new("!r") |> room.apply_all([name("First"), name("Second")])
  assert snapshot.name == Some("Second")
}

pub fn membership_transitions_test() {
  let snapshot =
    room.new("!r")
    |> room.apply_all([
      member("@a:x", "join"),
      member("@b:x", "invite"),
      member("@c:x", "join"),
      member("@c:x", "leave"),
    ])
  // Only currently-joined members are returned, sorted is not guaranteed.
  let joined = room.joined_members(snapshot) |> list.sort(by_string)
  assert joined == ["@a:x"]

  let assert Ok(b) = dict.get(snapshot.members, "@b:x")
  assert b.membership == room.Invited
  let assert Ok(c) = dict.get(snapshot.members, "@c:x")
  assert c.membership == room.Left
}

pub fn member_display_name_test() {
  let snapshot =
    room.new("!r")
    |> room.apply(ev(
      "{\"type\":\"m.room.member\",\"state_key\":\"@a:x\",\"content\":"
      <> "{\"membership\":\"join\",\"displayname\":\"Alice\"}}",
    ))
  let assert Ok(a) = dict.get(snapshot.members, "@a:x")
  assert a.display_name == Some("Alice")
  assert a.membership == room.Joined
}

pub fn non_state_events_ignored_test() {
  // A message event (no state_key) leaves the snapshot unchanged.
  let before = room.new("!r") |> room.apply(name("Keep"))
  let after =
    before
    |> room.apply(ev(
      "{\"type\":\"m.room.message\",\"content\":{\"msgtype\":\"m.text\",\"body\":\"hi\"}}",
    ))
  assert after.name == Some("Keep")
  assert after == before
}

pub fn unknown_state_type_ignored_test() {
  let snapshot =
    room.new("!r")
    |> room.apply(ev(
      "{\"type\":\"com.example.custom\",\"state_key\":\"\",\"content\":{\"x\":1}}",
    ))
  assert snapshot.name == None
  assert dict.size(snapshot.members) == 0
}

pub fn empty_room_defaults_test() {
  let snapshot = room.new("!empty:x")
  assert snapshot.id == "!empty:x"
  assert snapshot.name == None
  assert snapshot.topic == None
  assert snapshot.avatar == None
  assert room.joined_members(snapshot) == []
}

fn by_string(a: String, b: String) -> order.Order {
  string.compare(a, b)
}
