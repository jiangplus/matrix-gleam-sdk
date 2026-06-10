//// An end-to-end demonstration of the SDK:
////
////   1. Create (or log in to) three accounts: Alice, Bob, Carol.
////   2. Alice creates a private room and invites Bob and Carol, who join.
////   3. Alice sends a plaintext message; Bob reads it from his timeline.
////   4. All three publish device keys; Alice turns on encryption.
////   5. Alice establishes Olm sessions, shares a Megolm room key, and sends
////      an end-to-end encrypted message.
////   6. Bob and Carol sync, decrypt the room key (Olm) and the message
////      (Megolm), and print the plaintext.
////
//// Secrets come from a git-ignored `.env` (see `.env.example`):
////   MATRIX_HOMESERVER, MATRIX_PASSWORD, MATRIX_REGISTRATION_TOKEN
////
//// Run with:  gleam run -m examples/group_chat

import gleam/dict
import gleam/dynamic.{type Dynamic}
import gleam/dynamic/decode
import gleam/int
import gleam/io
import gleam/javascript/promise.{type Promise}
import gleam/json
import gleam/list
import gleam/option.{None, Some}
import gleam/result
import matrix
import matrix/api.{type Client}
import matrix/crypto.{type Vault}
import matrix/crypto/primitives.{JsonObject, JsonString}
import matrix/e2ee
import matrix/error.{type Error}
import matrix/event.{type Event}
import matrix/sync

const room_name = "Gleam E2EE demo"

pub fn main() {
  case load_config() {
    Error(missing) -> {
      io.println("Missing required .env value: " <> missing)
      io.println("Copy .env.example to .env and fill it in.")
    }
    Ok(config) -> {
      run(config)
      Nil
    }
  }
}

fn run(config: Config) -> Promise(Nil) {
  use outcome <- promise.map(flow(config))
  case outcome {
    Ok(_) -> io.println("\nDone. ✓")
    Error(error) -> io.println("\n✗ Failed: " <> describe(error))
  }
}

fn flow(config: Config) -> Promise(Result(Nil, Error)) {
  io.println("1. Seeding three accounts (login, or register if new)…")
  use alice <- promise.try_await(ensure_account(config, "gleam_alice"))
  use bob <- promise.try_await(ensure_account(config, "gleam_bob"))
  use carol <- promise.try_await(ensure_account(config, "gleam_carol"))
  io.println("   alice: " <> alice.user_id)
  io.println("   bob:   " <> bob.user_id)
  io.println("   carol: " <> carol.user_id)

  io.println("\n2. Alice creates a room and invites Bob & Carol…")
  use room <- promise.try_await(matrix.create_room(
    alice,
    name: Some(room_name),
    preset: matrix.TrustedPrivateChat,
    invite: [bob.user_id, carol.user_id],
  ))
  io.println("   room: " <> room)
  use _ <- promise.try_await(matrix.join(bob, room))
  use _ <- promise.try_await(matrix.join(carol, room))
  io.println("   Bob and Carol joined.")

  io.println("\n3. Alice sends a PLAINTEXT message…")
  use _ <- promise.try_await(matrix.send_text(
    alice,
    room,
    "Hello room — this message is NOT encrypted.",
  ))
  use _ <- promise.try_await(read_plaintext(bob, room, "Bob"))

  io.println("\n4. Publishing device keys and enabling encryption…")
  use alice_v <- promise.try_await(setup_vault(alice))
  use bob_v <- promise.try_await(setup_vault(bob))
  use carol_v <- promise.try_await(setup_vault(carol))
  use _ <- promise.try_await(enable_encryption(alice, room))
  io.println("   Device keys uploaded; room marked encrypted.")

  // Baseline sync tokens so the recipients only pick up what comes next.
  use bob_since <- promise.try_await(sync_token(bob))
  use carol_since <- promise.try_await(sync_token(carol))

  io.println("\n5. Alice shares the room key over Olm and sends an ENCRYPTED message…")
  use devices <- promise.try_await(e2ee.query_keys(alice, [
    bob.user_id,
    carol.user_id,
  ]))
  io.println("   Discovered " <> int.to_string(list.length(devices)) <> " recipient device(s).")
  use #(alice_v, _session_id) <- promise.try_await(e2ee.share_room_key(
    alice,
    alice_v,
    room,
    devices,
  ))
  use #(_alice_v, _event_id) <- promise.try_await(e2ee.send_encrypted(
    alice,
    alice_v,
    room,
    "m.room.message",
    message_content("Hello room — this message IS end-to-end encrypted!"),
  ))

  io.println("\n6. Bob and Carol sync, decrypt the key (Olm) and the message (Megolm)…")
  use _ <- promise.try_await(receive_encrypted(bob, bob_v, room, bob_since, "Bob"))
  use _ <- promise.try_await(receive_encrypted(
    carol,
    carol_v,
    room,
    carol_since,
    "Carol",
  ))
  promise.resolve(Ok(Nil))
}

// --- accounts ----------------------------------------------------------

/// Log in if the account exists, otherwise register it with the token.
fn ensure_account(config: Config, username: String) -> Promise(Result(Client, Error)) {
  use login <- promise.await(matrix.login(
    homeserver: config.homeserver,
    username: username,
    password: config.password,
  ))
  case login {
    Ok(client) -> promise.resolve(Ok(client))
    Error(_) ->
      matrix.register_with_token(
        homeserver: config.homeserver,
        username: username,
        password: config.password,
        registration_token: config.token,
      )
  }
}

// --- E2EE setup --------------------------------------------------------

/// Build a vault for a client's device and publish its keys.
fn setup_vault(client: Client) -> Promise(Result(Vault, Error)) {
  let vault = crypto.new(user_id: client.user_id, device_id: client.device_id)
  e2ee.publish_keys(client, vault, one_time_key_count: 10)
}

fn enable_encryption(client: Client, room: String) -> Promise(Result(Nil, Error)) {
  let content =
    json.object([#("algorithm", json.string(crypto.megolm_algorithm))])
  use _ <- promise.map_try(matrix.send_state(
    client,
    room,
    "m.room.encryption",
    "",
    content,
  ))
  Ok(Nil)
}

// --- receiving ---------------------------------------------------------

fn sync_token(client: Client) -> Promise(Result(String, Error)) {
  use batch <- promise.map_try(sync.once(client, since: None, timeout_ms: 0))
  Ok(batch.next_batch)
}

/// Read the room's recent timeline and print the first plaintext message.
fn read_plaintext(
  client: Client,
  room: String,
  who: String,
) -> Promise(Result(Nil, Error)) {
  use batch <- promise.map_try(sync.once(client, since: None, timeout_ms: 4000))
  case dict.get(batch.joined, room) {
    Ok(joined) ->
      case list.filter_map(joined.timeline.events, event.text) {
        [text, ..] -> io.println("   " <> who <> " reads: \"" <> text <> "\"")
        [] -> io.println("   " <> who <> ": (no message yet)")
      }
    Error(_) -> io.println("   " <> who <> ": (not in room yet)")
  }
  Ok(Nil)
}

/// Sync once from `since`, process to-device room keys, then decrypt the
/// encrypted timeline events.
fn receive_encrypted(
  client: Client,
  vault: Vault,
  room: String,
  since: String,
  who: String,
) -> Promise(Result(Nil, Error)) {
  use batch <- promise.map_try(sync.once(client, since: Some(since), timeout_ms: 5000))

  // 1. Store any room keys delivered over Olm to-device.
  let vault = list.fold(batch.to_device, vault, handle_to_device)

  // 2. Decrypt encrypted timeline events, threading the vault for replay
  //    tracking.
  case dict.get(batch.joined, room) {
    Ok(joined) -> {
      let _ =
        list.fold(joined.timeline.events, vault, fn(vault, event) {
          case event.event_type {
            "m.room.encrypted" ->
              case crypto.decrypt_room_event(vault, room, event.content) {
                Ok(#(vault, decrypted)) -> {
                  print_decrypted(who, decrypted.content)
                  vault
                }
                Error(_) -> {
                  io.println("   " <> who <> ": could not decrypt an event")
                  vault
                }
              }
            _ -> vault
          }
        })
      Nil
    }
    Error(_) -> io.println("   " <> who <> ": no room timeline")
  }
  Ok(Nil)
}

fn handle_to_device(vault: Vault, event: Event) -> Vault {
  case event.event_type {
    "m.room.encrypted" ->
      case decode_olm(event.content) {
        Ok(#(sender_key, ciphertext)) ->
          case crypto.decrypt_olm(vault, sender_key, ciphertext) {
            Ok(#(vault, decrypted)) ->
              case decrypted.event_type {
                "m.room_key" ->
                  crypto.add_inbound_session(vault, decrypted.content)
                  |> result.unwrap(vault)
                _ -> vault
              }
            Error(_) -> vault
          }
        Error(_) -> vault
      }
    _ -> vault
  }
}

fn print_decrypted(who: String, content: Dynamic) -> Nil {
  case decode.run(content, decode.at(["body"], decode.string)) {
    Ok(body) -> io.println("   " <> who <> " decrypted: \"" <> body <> "\"")
    Error(_) -> io.println("   " <> who <> " decrypted an event (no text body)")
  }
}

// --- decoders / content builders ---------------------------------------

fn decode_olm(content: Dynamic) -> Result(#(String, Dynamic), Nil) {
  let decoder = {
    use sender_key <- decode.field("sender_key", decode.string)
    use ciphertext <- decode.field("ciphertext", decode.dynamic)
    decode.success(#(sender_key, ciphertext))
  }
  decode.run(content, decoder) |> result.replace_error(Nil)
}

fn message_content(text: String) -> primitives.Json {
  JsonObject([
    #("msgtype", JsonString("m.text")),
    #("body", JsonString(text)),
  ])
}

// --- config / env ------------------------------------------------------

type Config {
  Config(homeserver: String, password: String, token: String)
}

fn load_config() -> Result(Config, String) {
  let _ = load_env_file(".env")
  use homeserver <- result.try(require("MATRIX_HOMESERVER"))
  use password <- result.try(require("MATRIX_PASSWORD"))
  use token <- result.try(require("MATRIX_REGISTRATION_TOKEN"))
  Ok(Config(homeserver:, password:, token:))
}

fn require(key: String) -> Result(String, String) {
  get_env(key) |> result.replace_error(key)
}

fn describe(error: Error) -> String {
  case error {
    error.Network(message) -> "network error: " <> message
    error.Server(status, code, message) ->
      "server " <> int.to_string(status) <> " " <> code <> " — " <> message
    error.RateLimited(_) -> "rate limited; try again shortly"
    error.Unexpected(message) -> message
  }
}

@external(javascript, "../env_ffi.mjs", "loadEnvFile")
fn load_env_file(path: String) -> Result(Nil, String)

@external(javascript, "../env_ffi.mjs", "getEnv")
fn get_env(key: String) -> Result(String, Nil)
