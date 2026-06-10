//// Register a new account on a homeserver using a pre-shared registration
//// token, then report the resulting session.
////
//// Secrets are read from a `.env` file (git-ignored) — see `.env.example`:
////
////   MATRIX_HOMESERVER=https://matrix.generic.dev
////   MATRIX_USERNAME=...
////   MATRIX_PASSWORD=...
////   MATRIX_REGISTRATION_TOKEN=...
////
//// Run with:  gleam run -m examples/register

import gleam/int
import gleam/io
import gleam/javascript/promise.{type Promise}
import gleam/result
import gleam/string
import matrix
import matrix/error.{type Error}

pub fn main() {
  case load_config() {
    Error(missing) -> {
      io.println("Missing required .env value: " <> missing)
      io.println("Copy .env.example to .env and fill it in.")
    }
    Ok(Config(homeserver, username, password, token)) -> {
      io.println("Registering @" <> username <> " on " <> homeserver <> " ...")
      run(homeserver, username, password, token)
      Nil
    }
  }
}

fn run(
  homeserver: String,
  username: String,
  password: String,
  token: String,
) -> Promise(Nil) {
  use outcome <- promise.map(matrix.register_with_token(
    homeserver: homeserver,
    username: username,
    password: password,
    registration_token: token,
  ))
  case outcome {
    Ok(client) -> {
      io.println("✓ Registered successfully!")
      io.println("  user_id:      " <> client.user_id)
      io.println("  device_id:    " <> client.device_id)
      io.println(
        "  access_token: " <> mask(client.access_token) <> "  (store securely)",
      )
    }
    Error(error) -> {
      io.println("✗ Registration failed:")
      io.println("  " <> describe(error))
    }
  }
}

// --- config from .env --------------------------------------------------

type Config {
  Config(homeserver: String, username: String, password: String, token: String)
}

fn load_config() -> Result(Config, String) {
  // Best-effort: real environment variables work without a file too.
  let _ = load_env_file(".env")
  use homeserver <- result.try(require("MATRIX_HOMESERVER"))
  use username <- result.try(require("MATRIX_USERNAME"))
  use password <- result.try(require("MATRIX_PASSWORD"))
  use token <- result.try(require("MATRIX_REGISTRATION_TOKEN"))
  Ok(Config(homeserver:, username:, password:, token:))
}

fn require(key: String) -> Result(String, String) {
  get_env(key) |> result.replace_error(key)
}

// --- helpers -----------------------------------------------------------

fn mask(token: String) -> String {
  case string.length(token) {
    0 -> "(none)"
    length -> "***" <> string.slice(token, length - 4, 4)
  }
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
