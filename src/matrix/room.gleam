//// Pure aggregation of room state events into a `Room` snapshot.
////
//// Matrix room state is an event log; the current state is whatever the
//// most recent event of each `(type, state_key)` pair says. Fold the
//// `state` then `timeline` events from each sync batch over a `Room`:
////
//// ```gleam
//// let room =
////   room.new(id)
////   |> room.apply_all(joined.state)
////   |> room.apply_all(joined.timeline.events)
//// ```

import gleam/dict.{type Dict}
import gleam/option.{type Option, None, Some}
import matrix/event.{type Event} as events

pub type Room {
  Room(
    id: String,
    name: Option(String),
    topic: Option(String),
    /// `mxc://` URI of the room avatar.
    avatar: Option(String),
    /// All users with known membership state, keyed by user ID.
    members: Dict(String, Member),
  )
}

pub type Member {
  Member(display_name: Option(String), membership: Membership)
}

pub type Membership {
  Joined
  Left
  Invited
  Banned
  Knocking
}

pub fn new(id: String) -> Room {
  Room(id:, name: None, topic: None, avatar: None, members: dict.new())
}

/// Apply one event to the snapshot. Non-state events and unknown state
/// types leave the room unchanged, so it is safe to feed entire timelines
/// through without filtering first.
pub fn apply(room: Room, event: Event) -> Room {
  case event.event_type, event.state_key {
    "m.room.name", Some(_) ->
      Room(..room, name: content_string(event, "name"))
    "m.room.topic", Some(_) ->
      Room(..room, topic: content_string(event, "topic"))
    "m.room.avatar", Some(_) ->
      Room(..room, avatar: content_string(event, "url"))
    "m.room.member", Some(user_id) -> {
      let member =
        Member(
          display_name: content_string(event, "displayname"),
          membership: case events.content_string(event, "membership") {
            Ok("join") -> Joined
            Ok("invite") -> Invited
            Ok("ban") -> Banned
            Ok("knock") -> Knocking
            _ -> Left
          },
        )
      Room(..room, members: dict.insert(room.members, user_id, member))
    }
    _, _ -> room
  }
}

pub fn apply_all(room: Room, events: List(Event)) -> Room {
  case events {
    [] -> room
    [first, ..rest] -> apply_all(apply(room, first), rest)
  }
}

/// User IDs of everyone currently joined.
pub fn joined_members(room: Room) -> List(String) {
  room.members
  |> dict.filter(fn(_, member) { member.membership == Joined })
  |> dict.keys
}

fn content_string(event: Event, field: String) -> Option(String) {
  option.from_result(events.content_string(event, field))
}
