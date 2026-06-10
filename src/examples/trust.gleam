//// A tour of the newer features against a live homeserver:
////
////   1. Search       — full-text search of a plaintext room.
////   2. Cross-signing — bootstrap the master/SSK/USK keys (UIA), self-sign
////                      this device, and verify the trust chain.
////   3. Key backup   — create a backup version, back up a Megolm session,
////                      fetch it back, decrypt it, and read a message with it.
////   4. Secret storage — stash the backup recovery key in SSSS (account data),
////                      read it back, and decrypt it with a passphrase.
////   5. SAS          — derive the emoji/decimal verification code locally.
////
//// Each step reports success or a graceful failure, so one unsupported
//// endpoint doesn't stop the tour.
////
//// Run with:  gleam run -m examples/trust

import gleam/bit_array
import gleam/dynamic/decode
import gleam/int
import gleam/io
import gleam/javascript/promise.{type Promise}
import gleam/json
import gleam/list
import gleam/option.{None, Some}
import gleam/result
import gleam/string
import matrix
import matrix/api.{type Client}
import matrix/crypto.{type Vault}
import matrix/crypto/cross_signing.{type CrossSigning}
import matrix/crypto/key_backup
import matrix/crypto/megolm
import matrix/crypto/primitives.{JsonArray, JsonObject, JsonString} as p
import matrix/crypto/secret_storage
import matrix/crypto/verification as sas
import matrix/e2ee
import matrix/error.{type Error}

pub fn main() {
  case load_config() {
    Error(missing) -> io.println("Missing .env value: " <> missing)
    Ok(config) -> {
      run(config)
      Nil
    }
  }
}

fn run(config: Config) -> Promise(Nil) {
  use outcome <- promise.await(setup(config))
  case outcome {
    Error(e) -> {
      io.println("Setup failed: " <> describe(e))
      promise.resolve(Nil)
    }
    Ok(#(client, vault)) -> {
      use _ <- promise.await(demo_search(client))
      use _ <- promise.await(demo_cross_signing(client, vault, config.password))
      use _ <- promise.await(demo_key_backup(client, vault))
      use _ <- promise.await(demo_secret_storage(client))
      demo_sas()
      io.println("\nDone.")
      promise.resolve(Nil)
    }
  }
}

fn setup(config: Config) -> Promise(Result(#(Client, Vault), Error)) {
  use client <- promise.try_await(ensure_account(config, "gleam_alice"))
  let vault = crypto.new(client.user_id, client.device_id)
  use vault <- promise.map_try(e2ee.publish_keys(client, vault, 10))
  io.println("Logged in as " <> client.user_id <> " (device " <> client.device_id <> ")")
  Ok(#(client, vault))
}

// === 1. Search =========================================================

fn demo_search(client: Client) -> Promise(Nil) {
  section("1. Search")
  use room <- step("create a plaintext room", matrix.create_room(
    client,
    name: Some("Search demo"),
    preset: matrix.PrivateChat,
    invite: [],
  ))
  case room {
    Error(_) -> promise.resolve(Nil)
    Ok(room) -> {
      use _ <- promise.await(send_each(client, room, [
        "the quick brown fox",
        "jumps over the lazy dog",
        "the fox is quick indeed",
      ]))
      use found <- promise.await(matrix.search(
        client,
        term: "fox",
        order_by: "recent",
        context: 0,
        from: None,
      ))
      case found {
        Ok(results) ->
          io.println(
            "   ✓ search \"fox\" -> "
            <> int.to_string(results.count)
            <> " hit(s); highlights: "
            <> string.join(results.highlights, ", "),
          )
        Error(e) -> io.println("   ✗ search: " <> describe(e))
      }
      promise.resolve(Nil)
    }
  }
}

// === 2. Cross-signing ==================================================

fn demo_cross_signing(client: Client, vault: Vault, password: String) -> Promise(Nil) {
  section("2. Cross-signing")
  let cs = cross_signing.create()
  use boot <- promise.await(bootstrap_cross_signing(client, cs, password))
  case boot {
    Error(e) -> {
      io.println("   ✗ bootstrap: " <> describe(e))
      promise.resolve(Nil)
    }
    Ok(_) -> {
      io.println("   ✓ uploaded master/self-signing/user-signing keys")
      // Self-sign this device with the self-signing key.
      let device_object = device_keys_object(client, vault)
      let signatures =
        cross_signing.sign_device(cs, client.user_id, client.device_id, device_object)
      use sig <- promise.await(e2ee.upload_signatures(client, signatures))
      case sig {
        Ok(_) -> io.println("   ✓ self-signed this device")
        Error(e) -> io.println("   ✗ device signature: " <> describe(e))
      }
      // Verify the chain locally: the master key signed the self-signing key.
      let ssk = cross_signing.self_signing_object(cs, client.user_id)
      let ok =
        cross_signing.verify_signature(ssk, client.user_id, cross_signing.master_key(cs))
      io.println("   ✓ trust chain verifies (master -> SSK): " <> yes_no(ok))
      promise.resolve(Nil)
    }
  }
}

/// Drive the UIA loop for `POST /keys/device_signing/upload`: first call gets a
/// session, the second resubmits with a password auth dict.
fn bootstrap_cross_signing(
  client: Client,
  cs: CrossSigning,
  password: String,
) -> Promise(Result(Nil, Error)) {
  let first = cross_signing.upload_payload(cs, client.user_id, None)
  use #(status, body) <- promise.try_await(api.request_status(
    client,
    api.Post,
    "/_matrix/client/v3/keys/device_signing/upload",
    [],
    Some(first),
  ))
  case status {
    200 -> promise.resolve(Ok(Nil))
    401 ->
      case decode.run(body, decode.at(["session"], decode.string)) {
        Ok(session) -> {
          let auth = password_auth(client.user_id, password, session)
          let retry = cross_signing.upload_payload(cs, client.user_id, Some(auth))
          e2ee.upload_cross_signing_keys(client, retry)
        }
        Error(_) ->
          promise.resolve(Error(error.Unexpected("401 without a UIA session")))
      }
    _ -> promise.resolve(Error(error.Server(status, "M_UNKNOWN", "")))
  }
}

fn password_auth(user_id: String, password: String, session: String) -> json.Json {
  json.object([
    #("type", json.string("m.login.password")),
    #(
      "identifier",
      json.object([
        #("type", json.string("m.id.user")),
        #("user", json.string(user_id)),
      ]),
    ),
    #("password", json.string(password)),
    #("session", json.string(session)),
  ])
}

/// Rebuild this device's `DeviceKeys` object (unsigned) — must match the form
/// uploaded by `publish_keys` so the cross-signature is over the same bytes.
fn device_keys_object(client: Client, vault: Vault) -> p.Json {
  let #(ed25519, curve25519) = crypto.identity_keys(vault)
  JsonObject([
    #(
      "algorithms",
      JsonArray([
        JsonString(crypto.olm_algorithm),
        JsonString(crypto.megolm_algorithm),
      ]),
    ),
    #("device_id", JsonString(client.device_id)),
    #("user_id", JsonString(client.user_id)),
    #(
      "keys",
      JsonObject([
        #("ed25519:" <> client.device_id, JsonString(ed25519)),
        #("curve25519:" <> client.device_id, JsonString(curve25519)),
      ]),
    ),
  ])
}

// === 3. Key backup =====================================================

fn demo_key_backup(client: Client, vault: Vault) -> Promise(Nil) {
  section("3. Key backup")
  let backup = key_backup.create()
  use version_r <- promise.await(e2ee.create_backup_version(
    client,
    key_backup.auth_data(backup),
  ))
  case version_r {
    Error(e) -> {
      io.println("   ✗ create version: " <> describe(e))
      promise.resolve(Nil)
    }
    Ok(version) -> {
      io.println("   ✓ created backup version " <> version)

      // A Megolm session to back up, plus a message encrypted with it.
      let out = megolm.create_outbound()
      let session_id = megolm.outbound_id(out)
      let #(_out, ciphertext) = megolm.encrypt(out, <<"a backed-up message":utf8>>)
      let assert Ok(inbound) = megolm.import_inbound(megolm.outbound_session_key(out))
      let exported = megolm.export_inbound(inbound)

      let #(our_ed, our_curve) = crypto.identity_keys(vault)
      let session_json =
        json.to_string(key_backup.backed_up_session(our_curve, our_ed, exported))
      let assert Ok(session_data) =
        key_backup.encrypt(key_backup.public_key(backup), <<session_json:utf8>>)
      let data = key_backup.key_backup_data(0, session_data)

      let room = "!gleam-backup-demo:generic.dev"
      use put <- promise.await(e2ee.put_backup_key(client, version, room, session_id, data))
      case put {
        Error(e) -> {
          io.println("   ✗ upload key: " <> describe(e))
          promise.resolve(Nil)
        }
        Ok(_) -> {
          io.println("   ✓ uploaded the session key to the backup")
          use fetched <- promise.await(e2ee.get_backup_key(client, version, room, session_id))
          case fetched {
            Error(e) -> io.println("   ✗ fetch key: " <> describe(e))
            Ok(#(ephemeral, ct, mac)) ->
              restore_and_decrypt(backup, ephemeral, ct, mac, ciphertext)
          }
          promise.resolve(Nil)
        }
      }
    }
  }
}

fn restore_and_decrypt(
  backup: key_backup.Backup,
  ephemeral: String,
  ciphertext: String,
  mac: String,
  encrypted_message: String,
) -> Nil {
  let data = key_backup.SessionData(ephemeral, ciphertext, mac)
  case key_backup.decrypt(backup, data) {
    Error(_) -> io.println("   ✗ could not decrypt the backed-up key")
    Ok(bytes) ->
      case restore_session(bytes) {
        Error(_) -> io.println("   ✗ restored key was malformed")
        Ok(session) ->
          case megolm.decrypt(session, encrypted_message) {
            Ok(#(_session, _index, plain)) ->
              io.println(
                "   ✓ restored the session and decrypted: \""
                <> bits_to_string(plain)
                <> "\"",
              )
            Error(_) -> io.println("   ✗ restored session could not decrypt")
          }
      }
  }
}

fn restore_session(bytes: BitArray) -> Result(megolm.Inbound, Nil) {
  use text <- result.try(bits_to_string_result(bytes))
  use session_key <- result.try(extract_session_key(text))
  megolm.import_exported(session_key)
}

fn extract_session_key(json_text: String) -> Result(String, Nil) {
  json.parse(json_text, decode.at(["session_key"], decode.string))
  |> result.replace_error(Nil)
}

// === 4. Secret storage =================================================

fn demo_secret_storage(client: Client) -> Promise(Nil) {
  section("4. Secret storage (SSSS)")
  // Derive a storage key from a passphrase and stash a secret (here, a
  // backup recovery key) encrypted in account data.
  let salt = p.encode_base64(p.random_bytes(16))
  let storage_key = secret_storage.key_from_passphrase("demo passphrase", salt, 100_000, 256)
  let recovery = key_backup.private_key(key_backup.create())
  let blob = secret_storage.encrypt(storage_key, "m.megolm_backup.v1", recovery)

  let account_data =
    json.object([
      #(
        "encrypted",
        json.object([
          #(
            "demo_key",
            json.object([
              #("iv", json.string(blob.iv)),
              #("ciphertext", json.string(blob.ciphertext)),
              #("mac", json.string(blob.mac)),
            ]),
          ),
        ]),
      ),
    ])
  use stored <- promise.await(matrix.set_account_data(
    client,
    "org.gleam.demo.secret",
    account_data,
  ))
  case stored {
    Error(e) -> {
      io.println("   ✗ store: " <> describe(e))
      promise.resolve(Nil)
    }
    Ok(_) -> {
      io.println("   ✓ stored an encrypted secret in account data")
      use read <- promise.await(matrix.account_data(client, "org.gleam.demo.secret"))
      case read {
        Error(e) -> io.println("   ✗ read back: " <> describe(e))
        Ok(data) ->
          case decode_blob(data) {
            Error(_) -> io.println("   ✗ stored blob was malformed")
            Ok(read_blob) ->
              case secret_storage.decrypt(storage_key, "m.megolm_backup.v1", read_blob) {
                Ok(decrypted) ->
                  io.println(
                    "   ✓ read it back and decrypted; matches original: "
                    <> yes_no(decrypted == recovery),
                  )
                Error(_) -> io.println("   ✗ decryption failed")
              }
          }
      }
      promise.resolve(Nil)
    }
  }
}

fn decode_blob(data: decode.Dynamic) -> Result(secret_storage.Encrypted, Nil) {
  let decoder =
    decode.at(["encrypted", "demo_key"], {
      use iv <- decode.field("iv", decode.string)
      use ciphertext <- decode.field("ciphertext", decode.string)
      use mac <- decode.field("mac", decode.string)
      decode.success(secret_storage.Encrypted(iv:, ciphertext:, mac:))
    })
  decode.run(data, decoder) |> result.replace_error(Nil)
}

// === 5. SAS (local derivation) =========================================

fn demo_sas() -> Nil {
  section("5. SAS verification code (derived locally)")
  let alice = sas.generate()
  let bob = sas.generate()
  let assert Ok(shared) = sas.shared_secret(alice, sas.public_key(bob))
  let info =
    sas.sas_info(
      sas.Party("@alice:generic.dev", "ALICE", sas.public_key(alice)),
      sas.Party("@bob:generic.dev", "BOB", sas.public_key(bob)),
      "verification-txn",
    )
  let names = list.map(sas.emoji(shared, info), sas.emoji_name)
  let #(d1, d2, d3) = sas.decimal(shared, info)
  io.println("   emoji:   " <> string.join(names, " "))
  io.println(
    "   decimal: "
    <> int.to_string(d1)
    <> "-"
    <> int.to_string(d2)
    <> "-"
    <> int.to_string(d3),
  )
  io.println("   (both devices derive the same code; the users compare them)")
}

// === helpers ===========================================================

fn section(title: String) -> Nil {
  io.println("\n" <> title <> " " <> string.repeat("-", 40 - string.length(title)))
}

fn step(
  label: String,
  work: Promise(Result(a, Error)),
  then: fn(Result(a, Error)) -> Promise(Nil),
) -> Promise(Nil) {
  use result <- promise.await(work)
  case result {
    Error(e) -> io.println("   ✗ " <> label <> ": " <> describe(e))
    Ok(_) -> Nil
  }
  then(result)
}

fn send_each(client: Client, room: String, bodies: List(String)) -> Promise(Nil) {
  case bodies {
    [] -> promise.resolve(Nil)
    [body, ..rest] -> {
      use _ <- promise.await(matrix.send_text(client, room, body))
      send_each(client, room, rest)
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

fn yes_no(value: Bool) -> String {
  case value {
    True -> "yes"
    False -> "no"
  }
}

fn bits_to_string(bytes: BitArray) -> String {
  case bit_array.to_string(bytes) {
    Ok(text) -> text
    Error(_) -> "(binary)"
  }
}

fn bits_to_string_result(bytes: BitArray) -> Result(String, Nil) {
  bit_array.to_string(bytes)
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
    error.Network(m) -> "network: " <> m
    error.Server(s, c, m) -> "server " <> int.to_string(s) <> " " <> c <> " " <> m
    error.RateLimited(_) -> "rate limited"
    error.Unexpected(m) -> m
  }
}

@external(javascript, "../env_ffi.mjs", "loadEnvFile")
fn load_env_file(path: String) -> Result(Nil, String)

@external(javascript, "../env_ffi.mjs", "getEnv")
fn get_env(key: String) -> Result(String, Nil)
