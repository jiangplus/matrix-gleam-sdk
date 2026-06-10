import gleam/dict
import gleam/json
import gleam/option.{None, Some}
import gleeunit
import matrix/api
import matrix/error
import matrix/event
import matrix/room
import matrix/sync

pub fn main() {
  gleeunit.main()
}

// A trimmed-down but structurally faithful /sync response, after the
// example in the spec (data/api/client-server/sync.yaml).
const sync_fixture = "
{
  \"next_batch\": \"s72595_4483_1934\",
  \"account_data\": {
    \"events\": [
      { \"type\": \"m.direct\", \"content\": { \"@bob:example.org\": [\"!dm:example.org\"] } }
    ]
  },
  \"rooms\": {
    \"join\": {
      \"!room:example.org\": {
        \"state\": {
          \"events\": [
            {
              \"type\": \"m.room.name\",
              \"event_id\": \"$state1\",
              \"sender\": \"@alice:example.org\",
              \"state_key\": \"\",
              \"origin_server_ts\": 1432735824000,
              \"content\": { \"name\": \"Gleam Chat\" }
            },
            {
              \"type\": \"m.room.member\",
              \"event_id\": \"$state2\",
              \"sender\": \"@alice:example.org\",
              \"state_key\": \"@alice:example.org\",
              \"origin_server_ts\": 1432735824001,
              \"content\": { \"membership\": \"join\", \"displayname\": \"Alice\" }
            }
          ]
        },
        \"timeline\": {
          \"events\": [
            {
              \"type\": \"m.room.message\",
              \"event_id\": \"$msg1\",
              \"sender\": \"@bob:example.org\",
              \"origin_server_ts\": 1432735824653,
              \"content\": {
                \"msgtype\": \"m.text\",
                \"body\": \"hello <world>\",
                \"format\": \"org.matrix.custom.html\",
                \"formatted_body\": \"hello <em>world</em>\"
              }
            }
          ],
          \"limited\": true,
          \"prev_batch\": \"t34-23535_0_0\"
        },
        \"ephemeral\": {
          \"events\": [
            { \"type\": \"m.typing\", \"content\": { \"user_ids\": [\"@bob:example.org\"] } }
          ]
        },
        \"unread_notifications\": { \"notification_count\": 5, \"highlight_count\": 1 }
      }
    },
    \"invite\": {
      \"!invited:example.org\": {
        \"invite_state\": {
          \"events\": [
            { \"type\": \"m.room.name\", \"sender\": \"@carol:example.org\", \"state_key\": \"\", \"content\": { \"name\": \"Secret Plans\" } }
          ]
        }
      }
    },
    \"leave\": { \"!gone:example.org\": {} }
  }
}
"

pub fn sync_decoder_test() {
  let assert Ok(batch) = json.parse(sync_fixture, sync.decoder())
  assert batch.next_batch == "s72595_4483_1934"
  assert dict.size(batch.joined) == 1
  assert batch.left == ["!gone:example.org"]

  let assert Ok(joined) = dict.get(batch.joined, "!room:example.org")
  assert joined.notification_count == 5
  assert joined.highlight_count == 1
  assert joined.timeline.limited
  assert joined.timeline.prev_batch == Some("t34-23535_0_0")

  let assert [message] = joined.timeline.events
  assert message.sender == Some("@bob:example.org")
  assert message.state_key == None
  assert event.text(message) == Ok("hello <world>")

  let assert Ok(invite_state) =
    dict.get(batch.invited, "!invited:example.org")
  let assert [invite_event] = invite_state
  assert event.content_string(invite_event, "name") == Ok("Secret Plans")

  let assert [direct] = batch.account_data
  assert direct.event_type == "m.direct"
}

pub fn sync_decoder_tolerates_minimal_response_test() {
  let assert Ok(batch) = json.parse("{\"next_batch\": \"s1\"}", sync.decoder())
  assert batch.next_batch == "s1"
  assert dict.size(batch.joined) == 0
  assert batch.account_data == []
}

pub fn event_message_test() {
  let assert Ok(batch) = json.parse(sync_fixture, sync.decoder())
  let assert Ok(joined) = dict.get(batch.joined, "!room:example.org")
  let assert [msg_event] = joined.timeline.events

  let assert Ok(message) = event.message(msg_event)
  assert message.msgtype == "m.text"
  assert message.body == "hello <world>"
  assert message.formatted_body == Some("hello <em>world</em>")

  // State events are not messages.
  let assert [name_event, ..] = joined.state
  assert event.message(name_event) == Error(Nil)
}

pub fn room_fold_test() {
  let assert Ok(batch) = json.parse(sync_fixture, sync.decoder())
  let assert Ok(joined) = dict.get(batch.joined, "!room:example.org")

  let snapshot =
    room.new("!room:example.org")
    |> room.apply_all(joined.state)
    |> room.apply_all(joined.timeline.events)

  assert snapshot.name == Some("Gleam Chat")
  assert snapshot.topic == None
  assert room.joined_members(snapshot) == ["@alice:example.org"]

  let assert Ok(alice) = dict.get(snapshot.members, "@alice:example.org")
  assert alice.display_name == Some("Alice")
  assert alice.membership == room.Joined
}

pub fn room_membership_change_test() {
  let join = member_event("@bob:example.org", "join")
  let leave = member_event("@bob:example.org", "leave")
  let snapshot = room.new("!r") |> room.apply(join) |> room.apply(leave)
  assert room.joined_members(snapshot) == []
}

pub fn error_from_body_test() {
  assert api.error_from_body(
      403,
      "{\"errcode\": \"M_FORBIDDEN\", \"error\": \"You are not invited\"}",
    )
    == error.Server(403, "M_FORBIDDEN", "You are not invited")

  assert api.error_from_body(
      429,
      "{\"errcode\": \"M_LIMIT_EXCEEDED\", \"error\": \"Slow down\", \"retry_after_ms\": 2000}",
    )
    == error.RateLimited(2000)

  // Garbage bodies (reverse proxies, captive portals) must not crash.
  assert api.error_from_body(502, "<html>Bad Gateway</html>")
    == error.Server(502, "M_UNKNOWN", "<html>Bad Gateway</html>")
}

pub fn transaction_ids_are_unique_test() {
  assert api.transaction_id() != api.transaction_id()
}

fn member_event(user_id: String, membership: String) -> event.Event {
  let json_text =
    "{\"type\": \"m.room.member\", \"state_key\": \""
    <> user_id
    <> "\", \"content\": {\"membership\": \""
    <> membership
    <> "\"}}"
  let assert Ok(parsed) = json.parse(json_text, event.decoder())
  parsed
}
