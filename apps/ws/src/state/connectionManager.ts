import { randomUUID } from "crypto";
import { createClient } from "redis";
import type { RedisClientType } from "redis";
import { WebSocket } from "ws";

type PubSubEnvelope = {
    message: string;
    excludeSocketId?: string;
};

/**
 * Room fan-out. If REDIS_URL is set, messages go through Redis Pub/Sub so
 * multiple WS processes can share rooms. If it is unset, messages are
 * broadcast in-process (single WS instance only: running several replicas
 * without Redis would split rooms between them).
 */
export class PubSubManager {
    private static instance: PubSubManager;
    private readonly redisSubClient: RedisClientType | null;
    private readonly redisPubClient: RedisClientType | null;
    private readonly subscriptions: Map<string, Set<WebSocket>>;
    private readonly channelHandlers: Map<string, (message: string) => void>;
    private readonly connectPromise: Promise<void>;

    private constructor() {
        const redisUrl = process.env.REDIS_URL;
        this.subscriptions = new Map();
        this.channelHandlers = new Map();

        if (redisUrl) {
            this.redisSubClient = createClient({ url: redisUrl });
            this.redisPubClient = createClient({ url: redisUrl });
            for (const client of [this.redisSubClient, this.redisPubClient]) {
                client.on("error", (error) => {
                    console.error("[ws] Redis error", error);
                });
            }
            this.connectPromise = this.connect();
        } else {
            this.redisSubClient = null;
            this.redisPubClient = null;
            this.connectPromise = Promise.resolve();
            console.log("[ws] Redis disabled; using local Pub/Sub (single instance only)");
        }
    }

    private async connect() {
        if (!this.redisSubClient || !this.redisPubClient) return;

        await Promise.all([
            this.redisSubClient.connect(),
            this.redisPubClient.connect(),
        ]);
        console.log("[ws] Redis Pub/Sub connected");
    }

    public static getInstance(): PubSubManager {
        if (!PubSubManager.instance) {
            PubSubManager.instance = new PubSubManager();
        }
        return PubSubManager.instance;
    }

    public async subscribeWs(roomId: string, socket: WebSocket) {
        await this.connectPromise;

        if (!this.subscriptions.has(roomId)) {
            this.subscriptions.set(roomId, new Set<WebSocket>());
        }
        this.subscriptions.get(roomId)?.add(socket);

        if (this.redisSubClient && this.subscriptions.get(roomId)?.size === 1) {
            const handler = (message: string) => {
                this.handleMessage(roomId, message);
            };
            this.channelHandlers.set(roomId, handler);
            await this.redisSubClient.subscribe(roomId, handler);
        }
    }

    public async unsubscribeWs(roomId: string, socket: WebSocket) {
        const sockets = this.subscriptions.get(roomId);
        sockets?.delete(socket);

        if (sockets && sockets.size === 0) {
            // Clear local state before awaiting so a concurrent re-join
            // starts from a clean slate instead of racing this cleanup.
            this.subscriptions.delete(roomId);
            const handler = this.channelHandlers.get(roomId);
            this.channelHandlers.delete(roomId);

            if (this.redisSubClient && handler) {
                await this.redisSubClient.unsubscribe(roomId, handler);
            }
        }
    }

    public async publishToRoom(roomId: string, message: string, excludeSocketId?: string) {
        await this.connectPromise;
        const envelope: PubSubEnvelope = { message, excludeSocketId };
        const payload = JSON.stringify(envelope);

        if (this.redisPubClient) {
            await this.redisPubClient.publish(roomId, payload);
        } else {
            this.handleMessage(roomId, payload);
        }
    }

    public handleMessage(roomId: string, rawMessage: string) {
        let payload = rawMessage;
        let excludeSocketId: string | undefined;

        try {
            const parsed = JSON.parse(rawMessage) as Partial<PubSubEnvelope>;
            if (typeof parsed?.message === "string") {
                payload = parsed.message;
                excludeSocketId = parsed.excludeSocketId;
            }
        } catch {
            // Backward compatibility for plain string payloads
        }

        this.subscriptions.get(roomId)?.forEach((socket) => {
            if (socket.readyState !== WebSocket.OPEN) return;

            if (excludeSocketId) {
                const currentSocketId = socketToId.get(socket);
                if (currentSocketId === excludeSocketId) {
                    return;
                }
            }

            socket.send(payload);
        });
    }

    public async disconnect() {
        if (!this.redisSubClient || !this.redisPubClient) return;

        await Promise.all([
            this.redisSubClient.quit(),
            this.redisPubClient.quit(),
        ]);
    }
}

const socketToId = new Map<WebSocket, string>();
const socketToUser = new Map<WebSocket, string>();
const socketToUsername = new Map<WebSocket, string>();
const socketToRooms = new Map<WebSocket, Set<string>>();

export function registerConnection(socket: WebSocket) {
    socketToId.set(socket, randomUUID());
    socketToRooms.set(socket, new Set<string>());
}

export function getSocketId(socket: WebSocket): string | undefined {
    return socketToId.get(socket);
}

export function attachUser(socket: WebSocket, userId: string, username: string = userId) {
    socketToUser.set(socket, userId);
    socketToUsername.set(socket, username);
}

export function getUserId(socket: WebSocket): string | undefined {
    return socketToUser.get(socket);
}

export function getUsername(socket: WebSocket): string | undefined {
    return socketToUsername.get(socket);
}

export function trackRoom(socket: WebSocket, roomId: string) {
    const rooms = socketToRooms.get(socket) ?? new Set<string>();
    rooms.add(roomId);
    socketToRooms.set(socket, rooms);
}

export function untrackRoom(socket: WebSocket, roomId: string) {
    const rooms = socketToRooms.get(socket);
    if (!rooms) return;
    rooms.delete(roomId);
}

export function getRoomsForSocket(socket: WebSocket): string[] {
    return [...(socketToRooms.get(socket) ?? new Set<string>())];
}

export function isSocketInRoom(socket: WebSocket, roomId: string): boolean {
    return socketToRooms.get(socket)?.has(roomId) ?? false;
}

export async function subscribeSocketToRoom(roomId: string, socket: WebSocket) {
    await PubSubManager.getInstance().subscribeWs(roomId, socket);
}

export async function unsubscribeSocketFromRoom(roomId: string, socket: WebSocket) {
    await PubSubManager.getInstance().unsubscribeWs(roomId, socket);
}

export async function publishToRoom(roomId: string, message: string, excludeSocketId?: string) {
    await PubSubManager.getInstance().publishToRoom(roomId, message, excludeSocketId);
}

export async function disconnectPubSub() {
    await PubSubManager.getInstance().disconnect();
}

export function cleanupConnection(socket: WebSocket): { userId?: string; roomIds: string[] } {
    const userId = socketToUser.get(socket);
    const roomIds = getRoomsForSocket(socket);

    socketToId.delete(socket);
    socketToUser.delete(socket);
    socketToUsername.delete(socket);
    socketToRooms.delete(socket);

    return { userId, roomIds };
}
