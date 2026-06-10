//// A tour of the SDK's everyday (non-encryption) surface:
////
////   • Profile API   — upload an avatar, set display name + avatar, read it back.
////   • Room mgmt     — create a room, set name/topic/avatar, invite, kick.
////   • Attachments   — upload and send a text file (m.file) and an image
////                     (m.image); download the image back and verify it.
////   • History API   — send several messages, then paginate backwards.
////
//// Secrets come from a git-ignored `.env` (see `.env.example`):
////   MATRIX_HOMESERVER, MATRIX_PASSWORD, MATRIX_REGISTRATION_TOKEN
////
//// Run with:  gleam run -m examples/showcase

import gleam/bit_array
import gleam/int
import gleam/io
import gleam/javascript/promise.{type Promise}
import gleam/list
import gleam/option.{None, Some}
import gleam/result
import matrix
import matrix/api.{type Client}
import matrix/error.{type Error}
import matrix/event

// A real (tiny) 1x1 PNG, so the image upload is honest about its type.
const png = <<
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0,
  0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 11, 73, 68, 65, 84, 120,
  218, 99, 100, 248, 207, 80, 15, 0, 3, 134, 1, 128, 90, 52, 125, 107, 0, 0, 0,
  0, 73, 69, 78, 68, 174, 66, 96, 130,
>>

pub fn main() {
  case load_config() {
    Error(missing) -> io.println("Missing required .env value: " <> missing)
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
  use alice <- promise.try_await(ensure_account(config, "gleam_alice"))
  use bob <- promise.try_await(ensure_account(config, "gleam_bob"))

  // === Profile API ===
  io.println("1. Profile API…")
  use avatar_mxc <- promise.try_await(matrix.upload(
    alice,
    content_type: "image/png",
    filename: "avatar.png",
    data: png,
  ))
  io.println("   uploaded avatar -> " <> avatar_mxc)
  use _ <- promise.try_await(matrix.set_display_name(alice, "Alice (Gleam)"))
  use _ <- promise.try_await(matrix.set_avatar_url(alice, avatar_mxc))
  use profile <- promise.try_await(matrix.profile(alice, alice.user_id))
  io.println(
    "   profile now: "
    <> option_or(profile.display_name, "(no name)")
    <> " / "
    <> option_or(profile.avatar, "(no avatar)"),
  )

  // === Room management ===
  io.println("\n2. Room management…")
  use room <- promise.try_await(matrix.create_room(
    alice,
    name: Some("Showcase"),
    preset: matrix.TrustedPrivateChat,
    invite: [],
  ))
  io.println("   created room " <> room)
  use _ <- promise.try_await(matrix.set_room_name(alice, room, "SDK Showcase"))
  use _ <- promise.try_await(matrix.set_room_topic(
    alice,
    room,
    "Demonstrating the matrix-gleam-sdk",
  ))
  use _ <- promise.try_await(matrix.set_room_avatar(alice, room, avatar_mxc))
  io.println("   set name, topic, and avatar")
  use _ <- promise.try_await(matrix.invite(alice, room, bob.user_id))
  use _ <- promise.try_await(matrix.join(bob, room))
  io.println("   invited and joined Bob")
  use _ <- promise.try_await(matrix.kick(
    alice,
    room,
    bob.user_id,
    Some("just demonstrating kick"),
  ))
  io.println("   kicked Bob")

  // === Attachments ===
  io.println("\n3. Attachments…")
  let text_file = <<"Hello from the Gleam SDK.\nThis is a .txt attachment.\n":utf8>>
  use _ <- promise.try_await(matrix.send_file(
    alice,
    room,
    filename: "note.txt",
    content_type: "text/plain",
    data: text_file,
  ))
  io.println("   sent note.txt (m.file)")
  use _ <- promise.try_await(matrix.send_image(
    alice,
    room,
    filename: "pixel.png",
    content_type: "image/png",
    width: 1,
    height: 1,
    data: png,
  ))
  io.println("   sent pixel.png (m.image)")

  // Download the avatar back and confirm the bytes survived the round trip.
  use downloaded <- promise.try_await(matrix.download(alice, avatar_mxc))
  io.println(
    "   downloaded avatar: "
    <> int.to_string(bit_array.byte_size(downloaded))
    <> " bytes, matches upload: "
    <> bool_to_string(downloaded == png),
  )

  // === History API ===
  io.println("\n4. History API…")
  use _ <- promise.try_await(send_numbered(alice, room, 1, 5))
  use page <- promise.try_await(matrix.messages(
    alice,
    room,
    direction: matrix.Backward,
    from: None,
    limit: 20,
  ))
  let texts =
    page.events
    |> list.filter_map(fn(e) {
      case event.text(e) {
        Ok(text) -> Ok(text)
        Error(_) -> Error(Nil)
      }
    })
  io.println(
    "   fetched "
    <> int.to_string(list.length(page.events))
    <> " timeline events; messages (newest first):",
  )
  list.each(texts, fn(text) { io.println("     • " <> text) })

  promise.resolve(Ok(Nil))
}

// --- helpers -----------------------------------------------------------

fn send_numbered(
  client: Client,
  room: String,
  from: Int,
  to: Int,
) -> Promise(Result(Nil, Error)) {
  case from > to {
    True -> promise.resolve(Ok(Nil))
    False -> {
      use _ <- promise.try_await(matrix.send_text(
        client,
        room,
        "history message #" <> int.to_string(from),
      ))
      send_numbered(client, room, from + 1, to)
    }
  }
}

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

fn option_or(value: option.Option(String), fallback: String) -> String {
  option.unwrap(value, fallback)
}

fn bool_to_string(value: Bool) -> String {
  case value {
    True -> "yes"
    False -> "no"
  }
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
