/**
 * matrix-gleam-sdk — idiomatic TypeScript wrapper.
 *
 * A thin, typed layer over the compiled Gleam SDK. Async methods return
 * Promises that resolve on success and reject with a {@link MatrixError}.
 *
 * ```ts
 * import { MatrixClient } from "matrix-gleam-sdk";
 * const client = await MatrixClient.login("https://matrix.org", "alice", "pw");
 * await client.sendText(roomId, "Hello from TypeScript!");
 * const batch = await client.sync();
 * ```
 *
 * The end-to-end encryption engine and the lower-level ratchets are available
 * under the {@link raw} namespace for advanced use.
 */
import {
  facade,
  syncMod,
  apiMod,
  call,
  opt,
  optionOf,
  arrayOf,
  gleamList,
  dictToObject,
  bytesOf,
  bitArrayOf,
  toGleamJson,
} from "./gleam";
import * as rawModules from "./raw";

export { MatrixError } from "./error";

// --- Public types ------------------------------------------------------

export type RoomPreset = "private" | "trusted_private" | "public";

export interface MatrixEvent {
  type: string;
  eventId: string | null;
  sender: string | null;
  stateKey: string | null;
  timestamp: number | null;
  content: any;
}

export interface Timeline {
  events: MatrixEvent[];
  limited: boolean;
  prevBatch: string | null;
}

export interface JoinedRoom {
  state: MatrixEvent[];
  timeline: Timeline;
  ephemeral: MatrixEvent[];
  accountData: MatrixEvent[];
  notificationCount: number;
  highlightCount: number;
}

export interface SyncResult {
  nextBatch: string;
  joined: Record<string, JoinedRoom>;
  invited: Record<string, MatrixEvent[]>;
  left: string[];
  accountData: MatrixEvent[];
  presence: MatrixEvent[];
  toDevice: MatrixEvent[];
}

export interface MessagesPage {
  events: MatrixEvent[];
  next: string | null;
}

export interface Profile {
  displayName: string | null;
  avatar: string | null;
}

export interface SearchResult {
  rank: number;
  event: MatrixEvent;
  before: MatrixEvent[];
  after: MatrixEvent[];
}

export interface SearchResults {
  count: number;
  results: SearchResult[];
  highlights: string[];
  nextBatch: string | null;
}

export interface RelationsPage {
  events: MatrixEvent[];
  nextBatch: string | null;
  prevBatch: string | null;
}

export interface EventContext {
  event: MatrixEvent | null;
  before: MatrixEvent[];
  after: MatrixEvent[];
  state: MatrixEvent[];
  start: string | null;
  end: string | null;
}

export interface Device {
  deviceId: string;
  displayName: string | null;
  lastSeenIp: string | null;
  lastSeenTs: number | null;
}

export interface HierarchyRoom {
  roomId: string;
  name: string | null;
  topic: string | null;
  canonicalAlias: string | null;
  numJoinedMembers: number;
  roomType: string | null;
}

export interface Hierarchy {
  rooms: HierarchyRoom[];
  nextBatch: string | null;
}

// --- Converters --------------------------------------------------------

function event(ev: any): MatrixEvent {
  return {
    type: ev.event_type,
    eventId: opt(ev.id),
    sender: opt(ev.sender),
    stateKey: opt(ev.state_key),
    timestamp: opt(ev.timestamp),
    content: ev.content,
  };
}

function timeline(t: any): Timeline {
  return {
    events: arrayOf(t.events, event),
    limited: t.limited,
    prevBatch: opt(t.prev_batch),
  };
}

function joinedRoom(jr: any): JoinedRoom {
  return {
    state: arrayOf(jr.state, event),
    timeline: timeline(jr.timeline),
    ephemeral: arrayOf(jr.ephemeral, event),
    accountData: arrayOf(jr.account_data, event),
    notificationCount: jr.notification_count,
    highlightCount: jr.highlight_count,
  };
}

function syncResult(s: any): SyncResult {
  return {
    nextBatch: s.next_batch,
    joined: dictToObject(s.joined, joinedRoom),
    invited: dictToObject(s.invited, (evs: any) => arrayOf(evs, event)),
    left: arrayOf(s.left),
    accountData: arrayOf(s.account_data, event),
    presence: arrayOf(s.presence, event),
    toDevice: arrayOf(s.to_device, event),
  };
}

function preset(value: RoomPreset): any {
  switch (value) {
    case "trusted_private":
      return new facade.TrustedPrivateChat();
    case "public":
      return new facade.PublicChat();
    default:
      return new facade.PrivateChat();
  }
}

function method(value: string): any {
  switch (value.toUpperCase()) {
    case "POST":
      return new apiMod.Post();
    case "PUT":
      return new apiMod.Put();
    case "DELETE":
      return new apiMod.Delete();
    default:
      return new apiMod.Get();
  }
}

// --- The client --------------------------------------------------------

export class MatrixClient {
  /** @internal */
  private constructor(private readonly gleam: any) {}

  // -- session --

  static async login(
    homeserver: string,
    username: string,
    password: string,
  ): Promise<MatrixClient> {
    return new MatrixClient(await call(facade.login(homeserver, username, password)));
  }

  static async register(
    homeserver: string,
    username: string,
    password: string,
    registrationToken: string,
  ): Promise<MatrixClient> {
    return new MatrixClient(
      await call(facade.register_with_token(homeserver, username, password, registrationToken)),
    );
  }

  static async restore(homeserver: string, accessToken: string): Promise<MatrixClient> {
    return new MatrixClient(await call(facade.restore(homeserver, accessToken)));
  }

  static versions(homeserver: string): Promise<string[]> {
    return call(facade.versions(homeserver), (l) => arrayOf<string>(l));
  }

  static loginFlows(homeserver: string): Promise<string[]> {
    return call(facade.login_flows(homeserver), (l) => arrayOf<string>(l));
  }

  get userId(): string {
    return this.gleam.user_id;
  }
  get deviceId(): string {
    return this.gleam.device_id;
  }
  get accessToken(): string {
    return this.gleam.access_token;
  }
  get homeserver(): string {
    return this.gleam.homeserver;
  }

  logout(): Promise<void> {
    return call(facade.logout(this.gleam));
  }

  // -- sending --

  /** Send a plain-text message, returning the new event ID. */
  sendText(roomId: string, body: string): Promise<string> {
    return call(facade.send_text(this.gleam, roomId, body));
  }

  sendHtml(roomId: string, body: string, html: string): Promise<string> {
    return call(facade.send_html(this.gleam, roomId, body, html));
  }

  /** Send an `m.room.message` with arbitrary content. */
  sendMessage(roomId: string, content: Record<string, any>): Promise<string> {
    return call(facade.send_event(this.gleam, roomId, "m.room.message", toGleamJson(content)));
  }

  sendEvent(roomId: string, eventType: string, content: Record<string, any>): Promise<string> {
    return call(facade.send_event(this.gleam, roomId, eventType, toGleamJson(content)));
  }

  sendState(
    roomId: string,
    eventType: string,
    stateKey: string,
    content: Record<string, any>,
  ): Promise<string> {
    return call(facade.send_state(this.gleam, roomId, eventType, stateKey, toGleamJson(content)));
  }

  sendReaction(roomId: string, targetEventId: string, key: string): Promise<string> {
    return call(facade.send_reaction(this.gleam, roomId, targetEventId, key));
  }

  sendReply(roomId: string, targetEventId: string, body: string): Promise<string> {
    return call(facade.send_reply(this.gleam, roomId, targetEventId, body));
  }

  editText(roomId: string, targetEventId: string, newBody: string): Promise<string> {
    return call(facade.edit_text(this.gleam, roomId, targetEventId, newBody));
  }

  redact(roomId: string, eventId: string, reason?: string): Promise<string> {
    return call(facade.redact(this.gleam, roomId, eventId, optionOf(reason)));
  }

  // -- rooms --

  createRoom(opts: {
    name?: string;
    preset?: RoomPreset;
    invite?: string[];
  } = {}): Promise<string> {
    return call(
      facade.create_room(
        this.gleam,
        optionOf(opts.name),
        preset(opts.preset ?? "private"),
        gleamList(opts.invite ?? []),
      ),
    );
  }

  join(roomIdOrAlias: string): Promise<string> {
    return call(facade.join(this.gleam, roomIdOrAlias));
  }
  leave(roomId: string): Promise<void> {
    return call(facade.leave(this.gleam, roomId));
  }
  forget(roomId: string): Promise<void> {
    return call(facade.forget(this.gleam, roomId));
  }
  knock(roomIdOrAlias: string, reason?: string): Promise<string> {
    return call(facade.knock(this.gleam, roomIdOrAlias, optionOf(reason)));
  }
  invite(roomId: string, userId: string): Promise<void> {
    return call(facade.invite(this.gleam, roomId, userId));
  }
  kick(roomId: string, userId: string, reason?: string): Promise<void> {
    return call(facade.kick(this.gleam, roomId, userId, optionOf(reason)));
  }
  ban(roomId: string, userId: string, reason?: string): Promise<void> {
    return call(facade.ban(this.gleam, roomId, userId, optionOf(reason)));
  }
  unban(roomId: string, userId: string): Promise<void> {
    return call(facade.unban(this.gleam, roomId, userId));
  }
  setRoomName(roomId: string, name: string): Promise<string> {
    return call(facade.set_room_name(this.gleam, roomId, name));
  }
  setRoomTopic(roomId: string, topic: string): Promise<string> {
    return call(facade.set_room_topic(this.gleam, roomId, topic));
  }
  setRoomAvatar(roomId: string, mxcUri: string): Promise<string> {
    return call(facade.set_room_avatar(this.gleam, roomId, mxcUri));
  }
  joinedRooms(): Promise<string[]> {
    return call(facade.joined_rooms(this.gleam), (l) => arrayOf<string>(l));
  }
  resolveAlias(alias: string): Promise<{ roomId: string; servers: string[] }> {
    return call(facade.resolve_alias(this.gleam, alias), (t) => ({
      roomId: t[0],
      servers: arrayOf<string>(t[1]),
    }));
  }

  // -- reading --

  /** Sync once. Pass `since` to continue; omit it for the initial snapshot. */
  sync(opts: { since?: string; timeoutMs?: number } = {}): Promise<SyncResult> {
    return call(
      syncMod.once(this.gleam, optionOf(opts.since), opts.timeoutMs ?? 30000),
      syncResult,
    );
  }

  messages(
    roomId: string,
    opts: { direction?: "backward" | "forward"; from?: string; limit?: number } = {},
  ): Promise<MessagesPage> {
    const dir =
      opts.direction === "forward"
        ? new facade.Forward()
        : new facade.Backward();
    return call(
      facade.messages(this.gleam, roomId, dir, optionOf(opts.from), opts.limit ?? 20),
      (m) => ({ events: arrayOf(m.events, event), next: opt(m.next) }),
    );
  }

  state(roomId: string): Promise<MatrixEvent[]> {
    return call(facade.state(this.gleam, roomId), (l) => arrayOf(l, event));
  }

  context(roomId: string, eventId: string, limit = 10): Promise<EventContext> {
    return call(facade.context(this.gleam, roomId, eventId, limit), (c) => {
      const anchor = opt<any>(c.event);
      return {
        event: anchor ? event(anchor) : null,
        before: arrayOf(c.before, event),
        after: arrayOf(c.after, event),
        state: arrayOf(c.state, event),
        start: opt(c.start),
        end: opt(c.end),
      };
    });
  }

  relations(
    roomId: string,
    eventId: string,
    opts: { relType?: string; from?: string; limit?: number } = {},
  ): Promise<RelationsPage> {
    return call(
      facade.relations(
        this.gleam,
        roomId,
        eventId,
        optionOf(opts.relType),
        optionOf(opts.from),
        opts.limit ?? 50,
      ),
      (r) => ({
        events: arrayOf(r.events, event),
        nextBatch: opt(r.next_batch),
        prevBatch: opt(r.prev_batch),
      }),
    );
  }

  search(opts: {
    term: string;
    orderBy?: "recent" | "rank";
    context?: number;
    from?: string;
  }): Promise<SearchResults> {
    return call(
      facade.search(
        this.gleam,
        opts.term,
        opts.orderBy ?? "recent",
        opts.context ?? 0,
        optionOf(opts.from),
      ),
      (s) => ({
        count: s.count,
        results: arrayOf(s.results, (r: any) => ({
          rank: r.rank,
          event: event(r.event),
          before: arrayOf(r.before, event),
          after: arrayOf(r.after, event),
        })),
        highlights: arrayOf<string>(s.highlights),
        nextBatch: opt(s.next_batch),
      }),
    );
  }

  // -- account data --

  accountData(eventType: string): Promise<any> {
    return call(facade.account_data(this.gleam, eventType));
  }
  setAccountData(eventType: string, content: Record<string, any>): Promise<void> {
    return call(facade.set_account_data(this.gleam, eventType, toGleamJson(content)));
  }
  roomAccountData(roomId: string, eventType: string): Promise<any> {
    return call(facade.room_account_data(this.gleam, roomId, eventType));
  }
  setRoomAccountData(roomId: string, eventType: string, content: Record<string, any>): Promise<void> {
    return call(
      facade.set_room_account_data(this.gleam, roomId, eventType, toGleamJson(content)),
    );
  }

  // -- presence --

  setTyping(roomId: string, typing: boolean): Promise<void> {
    return call(facade.set_typing(this.gleam, roomId, typing));
  }
  markRead(roomId: string, eventId: string): Promise<void> {
    return call(facade.mark_read(this.gleam, roomId, eventId));
  }

  // -- profile --

  profile(userId: string): Promise<Profile> {
    return call(facade.profile(this.gleam, userId), (p) => ({
      displayName: opt(p.display_name),
      avatar: opt(p.avatar),
    }));
  }
  setDisplayName(name: string): Promise<void> {
    return call(facade.set_display_name(this.gleam, name));
  }
  setAvatarUrl(mxcUri: string): Promise<void> {
    return call(facade.set_avatar_url(this.gleam, mxcUri));
  }

  // -- media --

  /** Upload bytes, returning the `mxc://` URI. */
  upload(contentType: string, filename: string, data: Uint8Array): Promise<string> {
    return call(facade.upload(this.gleam, contentType, filename, bitArrayOf(data)));
  }

  /** Download the bytes behind an `mxc://` URI. */
  download(mxcUri: string): Promise<Uint8Array> {
    return call(facade.download(this.gleam, mxcUri), bytesOf);
  }

  sendFile(
    roomId: string,
    filename: string,
    contentType: string,
    data: Uint8Array,
  ): Promise<string> {
    return call(facade.send_file(this.gleam, roomId, filename, contentType, bitArrayOf(data)));
  }

  sendImage(
    roomId: string,
    filename: string,
    contentType: string,
    width: number,
    height: number,
    data: Uint8Array,
  ): Promise<string> {
    return call(
      facade.send_image(this.gleam, roomId, filename, contentType, width, height, bitArrayOf(data)),
    );
  }

  // -- discovery --

  devices(): Promise<Device[]> {
    return call(facade.devices(this.gleam), (l) =>
      arrayOf(l, (d: any) => ({
        deviceId: d.device_id,
        displayName: opt(d.display_name),
        lastSeenIp: opt(d.last_seen_ip),
        lastSeenTs: opt(d.last_seen_ts),
      })),
    );
  }
  capabilities(): Promise<any> {
    return call(facade.capabilities(this.gleam));
  }
  mediaConfig(): Promise<any> {
    return call(facade.media_config(this.gleam));
  }
  hierarchy(spaceId: string, opts: { from?: string; limit?: number } = {}): Promise<Hierarchy> {
    return call(
      facade.hierarchy(this.gleam, spaceId, optionOf(opts.from), opts.limit ?? 50),
      (h) => ({
        rooms: arrayOf(h.rooms, (r: any) => ({
          roomId: r.room_id,
          name: opt(r.name),
          topic: opt(r.topic),
          canonicalAlias: opt(r.canonical_alias),
          numJoinedMembers: r.num_joined_members,
          roomType: opt(r.room_type),
        })),
        nextBatch: opt(h.next_batch),
      }),
    );
  }

  // -- escape hatch --

  /** Call any Client-Server endpoint the wrapper does not cover. */
  request(
    httpMethod: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    opts: { query?: Record<string, string>; body?: Record<string, any> } = {},
  ): Promise<any> {
    const query = gleamList(Object.entries(opts.query ?? {}));
    const body = opts.body === undefined ? optionOf(undefined) : optionOf(toGleamJson(opts.body));
    return call(apiMod.request(this.gleam, method(httpMethod), path, query, body));
  }
}

/**
 * Lower-level access to the compiled Gleam modules, for end-to-end
 * encryption (the `Vault`, Olm/Megolm, cross-signing, key backup, …) and
 * anything the typed wrapper does not surface. These expose the raw
 * Gleam-shaped API; see the Gleam source for their signatures.
 */
export const raw: {
  crypto: any;
  e2ee: any;
  olm: any;
  megolm: any;
  crossSigning: any;
  verification: any;
  secretStorage: any;
  keyBackup: any;
  primitives: any;
} = rawModules as any;
