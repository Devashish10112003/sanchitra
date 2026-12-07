import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";

import authRoute from "./routes/auth.route";
import roomRoutes from "./routes/room.route";
import { middleware } from "./middleware/middleware";

const app = express();
const port = Number(process.env.PORT ?? 3000);

// Behind Caddy / Cloudflare Tunnel: trust one proxy hop for protocol and client IP.
app.set("trust proxy", 1);
app.use(cors({ origin: process.env.FRONTEND_URL ?? "http://localhost:5173", credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.use("/api/v1/auth", authRoute);
app.use("/api/v1/room", middleware, roomRoutes);

app.listen(port, () => {
    console.log(`[http] Server is running on port ${port}`);
})