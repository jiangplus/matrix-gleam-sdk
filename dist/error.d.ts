/** An error from the SDK, mirroring the Gleam `matrix/error.Error` variants. */
export declare class MatrixError extends Error {
    readonly kind: "network" | "server" | "rate_limited" | "unexpected";
    readonly status?: number | undefined;
    readonly code?: string | undefined;
    readonly retryAfterMs?: number | undefined;
    constructor(kind: "network" | "server" | "rate_limited" | "unexpected", message: string, status?: number | undefined, code?: string | undefined, retryAfterMs?: number | undefined);
}
