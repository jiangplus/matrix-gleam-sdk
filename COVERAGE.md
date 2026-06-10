# Coverage vs. Cinny's `matrix-js-sdk` usage

This maps the `matrix-js-sdk` surface that [Cinny](https://github.com/cinnyapp/cinny)
actually exercises onto the matrix-gleam-sdk, so you can see what is covered, what
is covered *differently*, and what is intentionally out of scope.

The headline difference is architectural:

> **matrix-js-sdk is a stateful client.** It keeps an in-memory store of rooms,
> members, and timelines, and you read from it (`getRooms()`, `room.getLiveTimeline()`)
> and subscribe to it (`RoomEvent.Timeline`, `ClientEvent.Sync`).
>
> **matrix-gleam-sdk is functional.** It does HTTP + `/sync` and hands you the raw
> sync batches; you fold them into your own state with the pure `matrix/room`
> module. There is no live object graph and no event emitter — that is a deliberate
> design choice, not a missing feature. The *capabilities* are all here; the *shape*
> is different.

## Covered (protocol parity)

| Cinny / matrix-js-sdk | matrix-gleam-sdk |
|---|---|
| `login`, `loginFlows` | `matrix.login`, `matrix.login_flows` |
| `registerRequest` (token UIA) | `matrix.register_with_token` |
| `logout` | `matrix.logout` |
| token restore | `matrix.restore` |
| `startClient` / `ClientEvent.Sync` / sync state | `sync.once`, `sync.stream` (auto-retry loop) |
| `createRoom` | `matrix.create_room` |
| `joinRoom`, `leave`, `invite`, `kick`, `ban` (+ unban) | `matrix.join`, `leave`, `invite`, `kick`, `ban`, `unban` |
| `knockRoom`, `forgetRoom` | `matrix.knock`, `matrix.forget` |
| `getRoomIdForAlias` | `matrix.resolve_alias` |
| `sendStateEvent`; room name/topic/avatar | `matrix.send_state`, `set_room_name`, `set_room_topic`, `set_room_avatar` |
| `getStateEvent(s)` / `RoomState` | `matrix.state` + `room.apply`/`apply_all` (pure fold) |
| `sendMessage`, `sendEvent` | `matrix.send_text`, `send_html`, `send_message`, `send_event` |
| reactions (`m.annotation`) | `matrix.send_reaction` |
| replies (`m.in_reply_to`) | `matrix.send_reply` |
| edits (`m.replace`) | `matrix.edit_text` |
| `redactEvent` | `matrix.redact` |
| `scrollback` / `paginateEventTimeline` | `matrix.messages` (backward pagination + tokens) |
| `relations` / `getRelations` | `matrix.relations` |
| `getEventContext` | `matrix.context` |
| `sendTyping` | `matrix.set_typing` |
| `sendReadReceipt` / read markers | `matrix.mark_read` |
| `getAccountData`, `setAccountData` | `matrix.account_data`, `set_account_data` |
| room account data / tags | `matrix.room_account_data`, `set_room_account_data` |
| `getProfileInfo`, `setDisplayName`, `setAvatarUrl` | `matrix.profile`, `set_display_name`, `set_avatar_url` |
| `uploadContent` | `matrix.upload`; `send_file`, `send_image`, `send_media` |
| authenticated media download | `matrix.download` |
| `getCapabilities` | `matrix.capabilities` |
| `getMediaConfig` | `matrix.media_config` |
| `getPushRules`, `setPusher` | `matrix.push_rules`, `set_pusher` |
| `getDevices`, `deleteMultipleDevices` | `matrix.devices`, `delete_devices` (UIA-aware) |
| `getRoomHierarchy` (spaces) | `matrix.hierarchy` |
| `sendToDevice` | `e2ee.send_to_device` |
| device keys upload/query/claim | `e2ee.publish_keys`, `query_keys`, `claim_keys` |
| Olm/Megolm encrypt + decrypt; `isEncrypted`/`attemptDecryption` | `crypto.*` (full Olm + Megolm engine) — see [README](README.md#end-to-end-encryption) |
| full-text search (`search`) | `matrix.search` |
| cross-signing (`bootstrapCrossSigning`, signature upload) | `crypto/cross_signing` + `e2ee.upload_cross_signing_keys`, `upload_signatures` |
| SAS device verification (`requestDeviceVerification`, `VerifierEvent.ShowSas`) | `crypto/verification` (SAS emoji/decimal/MAC core) |
| secret storage / recovery key (SSSS) | `crypto/secret_storage` |
| key backup (`getKeyBackupInfo`, `createKeyBackupVersion`) | `crypto/key_backup` + `e2ee.create_backup_version`, `put_backup_key`, `get_backup_keys` |

Event field accessors (`getId`, `getSender`, `getType`, `getContent`, …) map to the
`matrix/event.Event` record fields and helpers (`event.text`, `event.message`,
`event.content_string`).

## Covered differently (functional, not stateful)

These Cinny usages read from matrix-js-sdk's local store or subscribe to its
emitters. matrix-gleam-sdk gives you the inputs and a pure way to maintain the
same state yourself:

| matrix-js-sdk (stateful) | matrix-gleam-sdk (functional) |
|---|---|
| `getRooms()`, `getRoom(id)`, `getVisibleRooms()` | track the `sync.Sync.joined` / `invited` / `left` maps yourself |
| `Room`, `RoomMember`, `RoomState` live objects | `room.Room` snapshot built with `room.apply_all` |
| `room.getLiveTimeline()`, `getEventTimeline()`, `getUnfilteredTimelineSet()` | `sync.Sync` timeline batches + `matrix.messages` for backfill |
| `RoomEvent.Timeline`, `RoomEvent.Receipt`, `RoomMemberEvent.Typing`, `ClientEvent.AccountData`, `UserEvent.Presence`, … emitters | inspect each `sync.Sync` batch in your `sync.stream` handler |
| `getMembers()`, `getMember(id)` | `room.joined_members` + the folded `members` map |
| `getCanonicalAlias()`, `getJoinRule()`, `getType()`, `isSpaceRoom()` | read the corresponding state events from a `room.Room` |
| `mxcUrlToHttp()` | `matrix.download` (returns bytes via authenticated media) |

## Crypto trust infrastructure — what's covered

The trust layer (the four subsystems above Olm/Megolm) is now implemented at the
**cryptographic and protocol level**, each byte-compatible with libolm where it
overlaps (`interop/interop.mjs`):

- **Cross-signing** (`matrix/crypto/cross_signing`) — the master / self-signing /
  user-signing key hierarchy, building the signed key objects and signatures, and
  verifying a trust chain (device ← SSK ← MSK).
- **SAS verification** (`matrix/crypto/verification`) — the Curve25519 SAS
  derivation, the emoji and decimal codes, and the MACs (matches libolm's `SAS`).
- **Secret storage / SSSS** (`matrix/crypto/secret_storage`) — AES-CTR + HMAC
  secret encryption, the PBKDF2 passphrase derivation, and the base58 recovery key.
- **Key backup** (`matrix/crypto/key_backup`) — the `m.megolm_backup.v1`
  asymmetric encryption (matches libolm's `PkEncryption`/`PkDecryption`).

What's left to the application on top of these primitives: driving the
`m.key.verification.*` to-device **state machine** (this module gives you the
crypto each step needs, not the message exchange), and the *policy* decisions
(when to trust, when to prompt). The reactive `CryptoEvent.*` emitters are, as
ever, replaced by inspecting `sync.Sync` batches.

## Out of scope (by design)

The lean core still deliberately stops short of these larger subsystems:

- **VoIP / calls** — `matrixRTC`, `MatrixRTCSession*`, the call widget driver,
  and the `_unstable_*` delayed-event and `queueToDevice` APIs Cinny uses for
  Element Call. This is a real-time media stack (WebRTC + an SFU client), not a
  Client-Server concern.
- **User directory search** — `searchUserDirectory` (message `search` *is* now
  covered).
- **Threads** as a first-class timeline concept (the underlying `m.thread`
  relation is reachable via `matrix.relations`).
- **QR-code device verification** (`m.reciprocate.v1`) — only the SAS method is
  implemented.

Anything not wrapped can still be called directly through `matrix/api`
(`api.request`, `api.expect`, `api.request_status`), which speaks any
Client-Server endpoint.
