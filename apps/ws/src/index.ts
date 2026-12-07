import { WebSocketServer } from "ws";
import { authenticateRequest } from "./auth";
import { handleSocketDisconnect } from "./handlers";
import { handleIncomingMessage } from "./router";
import { attachUser, disconnectPubSub, registerConnection } from "./state/connectionManager";

const port = Number(process.env.WS_PORT ?? 8080);
const wss = new WebSocketServer({ port });

// Browsers always send Origin on the handshake. Only accept our own frontend(s);
// requests with no Origin (non-browser clients) still need a valid JWT cookie.
const allowedOrigins = (process.env.FRONTEND_URL ?? "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);

wss.on("connection", (socket, request) => {
    const origin = request.headers.origin;
    if (origin && !allowedOrigins.includes(origin)) {
        console.warn(`[ws] rejected connection from origin ${origin}`);
        socket.close(4003, "Forbidden origin");
        return;
    }

    const userId = authenticateRequest(request);
    if (!userId) {
        socket.close(4001, "Unauthorized");
        return;
    }

    registerConnection(socket);
    attachUser(socket, userId);

    socket.on("message", (raw) => {
        void handleIncomingMessage(socket, raw);
    });

    socket.on("close", () => {
        void handleSocketDisconnect(socket);
    });

    socket.on("error", (error) => {
        console.error("[ws] socket error", error);
    });
});

wss.on("listening", () => {
    console.log(`[ws] WebSocket server listening on port ${port}`);
});

async function shutdown() {
    await disconnectPubSub();
    wss.close();
}

process.on("SIGINT", () => {
    void shutdown();
});

process.on("SIGTERM", () => {
    void shutdown();
});
