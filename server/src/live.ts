import type { NextFunction, Request, Response } from "express";

// Every browser that is listening for updates.
const clients = new Set<Response>();

// GET /api/live: keeps the connection open and sends a short message when something changes.
export function liveHandler(req: Request, res: Response) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 3000\n\n");
  clients.add(res);

  // A small message every 25 seconds keeps the connection from being closed as idle.
  const ping = setInterval(() => res.write(": ping\n\n"), 25000);
  req.on("close", () => {
    clearInterval(ping);
    clients.delete(res);
  });
}

// Tells every listening browser that something changed. No data is sent.
export function notifyChange(area: string) {
  for (const client of clients) {
    client.write(`event: changed\ndata: ${JSON.stringify({ area })}\n\n`);
  }
}

// Runs before the routes. After any save (POST, PUT, PATCH, DELETE) that succeeds, it notifies.
// Login and the Pass/Fail clicks on a checklist are skipped: they change nothing a list shows.
export function announceWrites(req: Request, res: Response, next: NextFunction) {
  const isWrite = req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS";
  const skip = req.path.startsWith("/auth") || /^\/(ftc|clearing|repair|packaging)\/mark$/.test(req.path);
  if (isWrite && !skip) {
    res.on("finish", () => {
      if (res.statusCode < 400) notifyChange(req.path.split("/")[1] ?? "");
    });
  }
  next();
}