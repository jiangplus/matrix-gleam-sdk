//// The single error type used throughout the SDK.

pub type Error {
  /// The HTTP request itself failed: offline, DNS failure, CORS, etc.
  Network(message: String)
  /// The homeserver returned a standard Matrix error response,
  /// e.g. `M_FORBIDDEN` or `M_UNKNOWN_TOKEN`.
  Server(status: Int, code: String, message: String)
  /// The homeserver rate-limited us (`M_LIMIT_EXCEEDED`). Wait the given
  /// number of milliseconds before retrying.
  RateLimited(retry_after_ms: Int)
  /// The response was successful but not the JSON shape we expected.
  Unexpected(message: String)
}
