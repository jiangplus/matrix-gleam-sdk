/**
 * Example: using matrix-gleam-sdk from TypeScript.
 *
 * After `npm install matrix-gleam-sdk`, import from the package root:
 *
 *   import { MatrixClient, MatrixError } from "matrix-gleam-sdk";
 *
 * (This file imports from the local build for the in-repo demo.)
 *
 * Build it as part of the bundle check, or run with a TS runner:
 *   npx tsx ts/example.ts   (with MATRIX_* env vars set)
 */
import { MatrixClient, MatrixError } from "./index";

async function main() {
  const homeserver = process.env.MATRIX_HOMESERVER ?? "https://matrix.generic.dev";

  // Log in (throws MatrixError on failure).
  let client: MatrixClient;
  try {
    client = await MatrixClient.login(
      homeserver,
      process.env.MATRIX_USER ?? "gleam_alice",
      process.env.MATRIX_PASSWORD ?? "",
    );
  } catch (e) {
    if (e instanceof MatrixError) {
      console.error(`login failed (${e.kind}, ${e.status ?? "-"}): ${e.message}`);
      return;
    }
    throw e;
  }

  console.log(`logged in as ${client.userId} on ${client.deviceId}`);

  // Create a room, send a message, react to it.
  const room = await client.createRoom({ name: "TS demo", preset: "private" });
  const eventId = await client.sendText(room, "Hello from TypeScript!");
  await client.sendReaction(room, eventId, "👋");

  // Paginate history.
  const page = await client.messages(room, { limit: 20 });
  for (const ev of page.events) {
    if (ev.type === "m.room.message") {
      console.log(`  <${ev.sender}> ${ev.content.body}`);
    }
  }

  // Search (plaintext rooms only).
  const found = await client.search({ term: "Hello", orderBy: "recent" });
  console.log(`search: ${found.count} hit(s)`);

  // One /sync round-trip.
  const batch = await client.sync({ timeoutMs: 0 });
  console.log(`sync: ${Object.keys(batch.joined).length} joined room(s)`);

  // Upload + send an attachment.
  const bytes = new TextEncoder().encode("a tiny text file");
  await client.sendFile(room, "note.txt", "text/plain", bytes);

  // End-to-end encryption lives under `raw` (the Gleam-shaped API):
  //   import { raw } from "matrix-gleam-sdk";
  //   const vault = raw.crypto.new$("@me:hs", client.deviceId);
  //   ...see the Gleam docs / examples for the E2EE flow.
}

main();
