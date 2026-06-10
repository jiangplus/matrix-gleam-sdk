export { MatrixError } from "./error";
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
export declare class MatrixClient {
    private readonly gleam;
    /** @internal */
    private constructor();
    static login(homeserver: string, username: string, password: string): Promise<MatrixClient>;
    static register(homeserver: string, username: string, password: string, registrationToken: string): Promise<MatrixClient>;
    static restore(homeserver: string, accessToken: string): Promise<MatrixClient>;
    static versions(homeserver: string): Promise<string[]>;
    static loginFlows(homeserver: string): Promise<string[]>;
    get userId(): string;
    get deviceId(): string;
    get accessToken(): string;
    get homeserver(): string;
    logout(): Promise<void>;
    /** Send a plain-text message, returning the new event ID. */
    sendText(roomId: string, body: string): Promise<string>;
    sendHtml(roomId: string, body: string, html: string): Promise<string>;
    /** Send an `m.room.message` with arbitrary content. */
    sendMessage(roomId: string, content: Record<string, any>): Promise<string>;
    sendEvent(roomId: string, eventType: string, content: Record<string, any>): Promise<string>;
    sendState(roomId: string, eventType: string, stateKey: string, content: Record<string, any>): Promise<string>;
    sendReaction(roomId: string, targetEventId: string, key: string): Promise<string>;
    sendReply(roomId: string, targetEventId: string, body: string): Promise<string>;
    editText(roomId: string, targetEventId: string, newBody: string): Promise<string>;
    redact(roomId: string, eventId: string, reason?: string): Promise<string>;
    createRoom(opts?: {
        name?: string;
        preset?: RoomPreset;
        invite?: string[];
    }): Promise<string>;
    join(roomIdOrAlias: string): Promise<string>;
    leave(roomId: string): Promise<void>;
    forget(roomId: string): Promise<void>;
    knock(roomIdOrAlias: string, reason?: string): Promise<string>;
    invite(roomId: string, userId: string): Promise<void>;
    kick(roomId: string, userId: string, reason?: string): Promise<void>;
    ban(roomId: string, userId: string, reason?: string): Promise<void>;
    unban(roomId: string, userId: string): Promise<void>;
    setRoomName(roomId: string, name: string): Promise<string>;
    setRoomTopic(roomId: string, topic: string): Promise<string>;
    setRoomAvatar(roomId: string, mxcUri: string): Promise<string>;
    joinedRooms(): Promise<string[]>;
    resolveAlias(alias: string): Promise<{
        roomId: string;
        servers: string[];
    }>;
    /** Sync once. Pass `since` to continue; omit it for the initial snapshot. */
    sync(opts?: {
        since?: string;
        timeoutMs?: number;
    }): Promise<SyncResult>;
    messages(roomId: string, opts?: {
        direction?: "backward" | "forward";
        from?: string;
        limit?: number;
    }): Promise<MessagesPage>;
    state(roomId: string): Promise<MatrixEvent[]>;
    context(roomId: string, eventId: string, limit?: number): Promise<EventContext>;
    relations(roomId: string, eventId: string, opts?: {
        relType?: string;
        from?: string;
        limit?: number;
    }): Promise<RelationsPage>;
    search(opts: {
        term: string;
        orderBy?: "recent" | "rank";
        context?: number;
        from?: string;
    }): Promise<SearchResults>;
    accountData(eventType: string): Promise<any>;
    setAccountData(eventType: string, content: Record<string, any>): Promise<void>;
    roomAccountData(roomId: string, eventType: string): Promise<any>;
    setRoomAccountData(roomId: string, eventType: string, content: Record<string, any>): Promise<void>;
    setTyping(roomId: string, typing: boolean): Promise<void>;
    markRead(roomId: string, eventId: string): Promise<void>;
    profile(userId: string): Promise<Profile>;
    setDisplayName(name: string): Promise<void>;
    setAvatarUrl(mxcUri: string): Promise<void>;
    /** Upload bytes, returning the `mxc://` URI. */
    upload(contentType: string, filename: string, data: Uint8Array): Promise<string>;
    /** Download the bytes behind an `mxc://` URI. */
    download(mxcUri: string): Promise<Uint8Array>;
    sendFile(roomId: string, filename: string, contentType: string, data: Uint8Array): Promise<string>;
    sendImage(roomId: string, filename: string, contentType: string, width: number, height: number, data: Uint8Array): Promise<string>;
    devices(): Promise<Device[]>;
    capabilities(): Promise<any>;
    mediaConfig(): Promise<any>;
    hierarchy(spaceId: string, opts?: {
        from?: string;
        limit?: number;
    }): Promise<Hierarchy>;
    /** Call any Client-Server endpoint the wrapper does not cover. */
    request(httpMethod: "GET" | "POST" | "PUT" | "DELETE", path: string, opts?: {
        query?: Record<string, string>;
        body?: Record<string, any>;
    }): Promise<any>;
}
/**
 * Lower-level access to the compiled Gleam modules, for end-to-end
 * encryption (the `Vault`, Olm/Megolm, cross-signing, key backup, …) and
 * anything the typed wrapper does not surface. These expose the raw
 * Gleam-shaped API; see the Gleam source for their signatures.
 */
export declare const raw: {
    crypto: any;
    e2ee: any;
    olm: any;
    megolm: any;
    crossSigning: any;
    verification: any;
    secretStorage: any;
    keyBackup: any;
    primitives: any;
};
