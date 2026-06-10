//// The HTTP wiring that connects a `crypto.Vault` to a homeserver: the key
//// endpoints (`/keys/upload`, `/keys/query`, `/keys/claim`), to-device
//// messaging, and convenience flows for sharing a room key and sending an
//// encrypted message.
////
//// The Vault stays pure; this module is the only place E2EE touches the
//// network. Each function takes a `Client` (from `matrix/api`) and threads
//// the Vault through, returning the updated Vault alongside any result.

import gleam/dict.{type Dict}
import gleam/dynamic/decode.{type Decoder}
import gleam/javascript/promise.{type Promise}
import gleam/json.{type Json}
import gleam/list
import gleam/option.{None, Some}
import gleam/result
import matrix/api.{type Client}
import matrix/crypto.{type Vault}
import matrix/crypto/primitives.{type Json as CanonicalJson}
import matrix/error.{type Error}

/// A peer device's published identity keys.
pub type Device {
  Device(
    user_id: String,
    device_id: String,
    ed25519: String,
    curve25519: String,
  )
}

// --- Key publication ---------------------------------------------------

/// Publish this device's identity keys and a batch of one-time keys via
/// `POST /keys/upload`, marking them published on success. Returns the vault
/// with the published one-time keys recorded.
pub fn publish_keys(
  client: Client,
  vault: Vault,
  one_time_key_count count: Int,
) -> Promise(Result(Vault, Error)) {
  let #(vault, one_time_keys) = crypto.one_time_keys(vault, count)
  let body =
    json.object([
      #("device_keys", crypto.device_keys(vault)),
      #("one_time_keys", one_time_keys),
    ])
  use response <- promise.map_try(api.request(
    client,
    api.Post,
    "/_matrix/client/v3/keys/upload",
    [],
    Some(body),
  ))
  let _ = response
  Ok(crypto.mark_keys_published(vault))
}

// --- Key discovery -----------------------------------------------------

/// Look up the identity keys of every device for the given users via
/// `POST /keys/query`.
pub fn query_keys(
  client: Client,
  users: List(String),
) -> Promise(Result(List(Device), Error)) {
  let body =
    json.object([
      #(
        "device_keys",
        json.object(list.map(users, fn(u) { #(u, json.preprocessed_array([])) })),
      ),
    ])
  api.expect(
    client,
    api.Post,
    "/_matrix/client/v3/keys/query",
    [],
    Some(body),
    device_query_decoder(),
  )
}

/// Claim one one-time key per requested device via `POST /keys/claim`,
/// returning `#(device, claimed_one_time_key_base64)` for each device a key
/// was available for.
pub fn claim_keys(
  client: Client,
  devices: List(Device),
) -> Promise(Result(List(#(Device, String)), Error)) {
  let by_user = group_by_user(devices)
  let request =
    json.object([
      #(
        "one_time_keys",
        json.object(
          list.map(by_user, fn(entry) {
            let #(user, user_devices) = entry
            #(
              user,
              json.object(
                list.map(user_devices, fn(d) {
                  #(d.device_id, json.string("signed_curve25519"))
                }),
              ),
            )
          }),
        ),
      ),
    ])
  use claimed <- promise.map_try(api.expect(
    client,
    api.Post,
    "/_matrix/client/v3/keys/claim",
    [],
    Some(request),
    claim_decoder(),
  ))
  // Match each claimed key back to its Device by (user, device).
  Ok(
    list.filter_map(devices, fn(device) {
      case dict.get(claimed, device.user_id <> "|" <> device.device_id) {
        Ok(key) -> Ok(#(device, key))
        Error(_) -> Error(Nil)
      }
    }),
  )
}

// --- To-device messaging -----------------------------------------------

/// Send to-device `messages` (a map of user -> device -> content) via
/// `PUT /sendToDevice/{eventType}/{txnId}`.
pub fn send_to_device(
  client: Client,
  event_type: String,
  messages: Json,
) -> Promise(Result(Nil, Error)) {
  let path =
    "/_matrix/client/v3/sendToDevice/"
    <> api.encode(event_type)
    <> "/"
    <> api.transaction_id()
  let body = json.object([#("messages", messages)])
  api.expect(client, api.Put, path, [], Some(body), decode.success(Nil))
}

// --- High-level flows --------------------------------------------------

/// Start (if needed) a Megolm session for `room_id` and share its key with
/// every given device: claim a one-time key per device, establish an Olm
/// session, and send the `m.room_key` to-device. Returns the updated vault
/// and the session ID.
pub fn share_room_key(
  client: Client,
  vault: Vault,
  room_id: String,
  devices: List(Device),
) -> Promise(Result(#(Vault, String), Error)) {
  let #(vault, session_id) = crypto.ensure_room_session(vault, room_id)

  // Establish Olm sessions with any device we don't already have one for.
  let missing =
    list.filter(devices, fn(d) { !crypto.has_olm_session(vault, d.curve25519) })
  use claimed <- promise.try_await(claim_keys(client, missing))
  let vault =
    list.fold(claimed, vault, fn(acc, entry) {
      let #(device, one_time) = entry
      case
        crypto.establish_olm(
          acc,
          peer_identity: device.curve25519,
          peer_one_time: one_time,
        )
      {
        Ok(updated) -> updated
        Error(_) -> acc
      }
    })

  case crypto.room_key(vault, room_id) {
    Error(_) -> promise.resolve(Error(error.Unexpected("no room session")))
    Ok(#(vault, key_content)) -> {
      // Encrypt the room key to each device we have a session with.
      let #(vault, messages) =
        encrypt_room_key_to_devices(vault, devices, key_content)
      // Olm to-device messages are sent as `m.room.encrypted` events; the
      // algorithm lives inside the content, not in the event type.
      use _ <- promise.map_try(send_to_device(
        client,
        "m.room.encrypted",
        messages,
      ))
      Ok(#(vault, session_id))
    }
  }
}

/// Encrypt and send a room event with the room's Megolm session via
/// `PUT /rooms/{roomId}/send/m.room.encrypted/{txnId}`. The key must already
/// be shared (see `share_room_key`). Returns the updated vault and event ID.
pub fn send_encrypted(
  client: Client,
  vault: Vault,
  room_id: String,
  event_type: String,
  content: CanonicalJson,
) -> Promise(Result(#(Vault, String), Error)) {
  case crypto.encrypt_room_event(vault, room_id, event_type, content) {
    Error(_) -> promise.resolve(Error(error.Unexpected("no room session")))
    Ok(#(vault, encrypted)) -> {
      let path =
        "/_matrix/client/v3/rooms/"
        <> api.encode(room_id)
        <> "/send/m.room.encrypted/"
        <> api.transaction_id()
      use event_id <- promise.map_try(api.expect(
        client,
        api.Put,
        path,
        [],
        Some(encrypted),
        decode.at(["event_id"], decode.string),
      ))
      Ok(#(vault, event_id))
    }
  }
}

fn encrypt_room_key_to_devices(
  vault: Vault,
  devices: List(Device),
  key_content: CanonicalJson,
) -> #(Vault, Json) {
  let #(vault, entries) =
    list.fold(devices, #(vault, []), fn(acc, device) {
      let #(vault, messages) = acc
      case
        crypto.encrypt_olm(
          vault,
          peer_identity: device.curve25519,
          recipient_user: device.user_id,
          recipient_ed25519: device.ed25519,
          event_type: "m.room_key",
          content: key_content,
        )
      {
        Ok(#(vault, content)) -> #(vault, [
          #(device.user_id, device.device_id, content),
          ..messages
        ])
        Error(_) -> #(vault, messages)
      }
    })
  #(vault, nest_messages(entries))
}

/// Build the `messages` map: `{ user_id: { device_id: content } }`.
fn nest_messages(entries: List(#(String, String, Json))) -> Json {
  let by_user =
    list.fold(entries, dict.new(), fn(acc, entry) {
      let #(user, device, content) = entry
      let existing = dict.get(acc, user) |> result.unwrap([])
      dict.insert(acc, user, [#(device, content), ..existing])
    })
  json.object(
    dict.to_list(by_user)
    |> list.map(fn(entry) { #(entry.0, json.object(entry.1)) }),
  )
}

fn group_by_user(devices: List(Device)) -> List(#(String, List(Device))) {
  list.fold(devices, dict.new(), fn(acc, device) {
    let existing = dict.get(acc, device.user_id) |> result.unwrap([])
    dict.insert(acc, device.user_id, [device, ..existing])
  })
  |> dict.to_list
}

// --- Decoders ----------------------------------------------------------

fn device_query_decoder() -> Decoder(List(Device)) {
  use device_keys <- decode.field(
    "device_keys",
    decode.dict(
      decode.string,
      decode.dict(decode.string, device_keys_decoder()),
    ),
  )
  decode.success(
    dict.to_list(device_keys)
    |> list.flat_map(fn(user_entry) {
      let #(user_id, devices) = user_entry
      dict.to_list(devices)
      |> list.filter_map(fn(device_entry) {
        let #(device_id, keys) = device_entry
        case
          dict.get(keys, "ed25519:" <> device_id),
          dict.get(keys, "curve25519:" <> device_id)
        {
          Ok(ed25519), Ok(curve25519) ->
            Ok(Device(user_id:, device_id:, ed25519:, curve25519:))
          _, _ -> Error(Nil)
        }
      })
    }),
  )
}

fn device_keys_decoder() -> Decoder(Dict(String, String)) {
  decode.at(["keys"], decode.dict(decode.string, decode.string))
}

fn claim_decoder() -> Decoder(Dict(String, String)) {
  use one_time_keys <- decode.field(
    "one_time_keys",
    decode.dict(
      decode.string,
      decode.dict(decode.string, one_time_key_decoder()),
    ),
  )
  // Flatten to a "<user>|<device>" -> key map.
  decode.success(
    dict.to_list(one_time_keys)
    |> list.flat_map(fn(user_entry) {
      let #(user_id, devices) = user_entry
      dict.to_list(devices)
      |> list.filter_map(fn(device_entry) {
        let #(device_id, key) = device_entry
        case key {
          Some(value) -> Ok(#(user_id <> "|" <> device_id, value))
          None -> Error(Nil)
        }
      })
    })
    |> dict.from_list,
  )
}

/// The claim response maps `signed_curve25519:<id>` -> key object; we take
/// the first key's `key` field.
fn one_time_key_decoder() -> Decoder(option.Option(String)) {
  use entries <- decode.then(decode.dict(
    decode.string,
    decode.at(["key"], decode.string),
  ))
  decode.success(option.from_result(list.first(dict.values(entries))))
}
