/** An error from the SDK, mirroring the Gleam `matrix/error.Error` variants. */
export class MatrixError extends Error {
  constructor(
    public readonly kind: "network" | "server" | "rate_limited" | "unexpected",
    message: string,
    public readonly status?: number,
    public readonly code?: string,
    public readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "MatrixError";
  }
}
