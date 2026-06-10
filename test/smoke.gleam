//// Live connectivity check against matrix.org (no credentials needed).
//// Run with: gleam run -m smoke

import gleam/io
import gleam/javascript/promise
import gleam/string
import matrix

pub fn main() {
  use outcome <- promise.map(matrix.versions("https://matrix.org/"))
  case outcome {
    Ok(versions) ->
      io.println("matrix.org supports: " <> string.join(versions, ", "))
    Error(_) -> io.println("smoke test failed: could not reach matrix.org")
  }
}
