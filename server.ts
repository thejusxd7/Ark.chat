import express from "express";
import path from "path";
import http from "http";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";

const app = express();
const server = http.createServer(app);
const PORT = 3000;

// Set up WebSocket server
const wss = new WebSocketServer({ noServer: true });

interface ChatClient {
  id: string;
  ws: WebSocket;
  status: "idle" | "waiting" | "matched";
  partnerId: string | null;
  isAlive: boolean;
}

const clients = new Map<string, ChatClient>();
let waitingQueue: string[] = []; // Queue of waiting client IDs

// Fast helper to generate unique IDs
function generateId(): string {
  return (
    Math.random().toString(36).substring(2, 11) +
    Math.random().toString(36).substring(2, 11)
  );
}

// Broadcast online count and current status of clients
function broadcastStats() {
  const onlineCount = clients.size;
  const data = JSON.stringify({
    type: "stats",
    onlineCount,
  });
  for (const client of clients.values()) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(data);
    }
  }
}

function sendToClient(id: string, message: any) {
  const client = clients.get(id);
  if (client && client.ws.readyState === WebSocket.OPEN) {
    client.ws.send(JSON.stringify(message));
  }
}

// Leave active chat or stop searching
function leaveChat(clientId: string, notifyPartner = true) {
  const client = clients.get(clientId);
  if (!client) return;

  // Clear from queue if wait state
  waitingQueue = waitingQueue.filter((id) => id !== clientId);

  if (client.status === "matched" && client.partnerId) {
    const partnerId = client.partnerId;
    const partner = clients.get(partnerId);

    if (partner) {
      partner.status = "idle";
      partner.partnerId = null;
      if (notifyPartner) {
        sendToClient(partnerId, { type: "status", status: "disconnected" });
        sendToClient(partnerId, {
          type: "sys_msg",
          text: "Stranger has disconnected.",
        });
      }
    }

    client.status = "idle";
    client.partnerId = null;
  } else if (client.status === "waiting") {
    client.status = "idle";
  }

  sendToClient(clientId, { type: "status", status: "idle" });
}

// Pair up clients waiting in queue
function attemptMatching() {
  // Prune any disconnected/invalid ids
  waitingQueue = waitingQueue.filter((id) => {
    const client = clients.get(id);
    return (
      client &&
      client.status === "waiting" &&
      client.ws.readyState === WebSocket.OPEN
    );
  });

  while (waitingQueue.length >= 2) {
    const id1 = waitingQueue.shift()!;
    const id2 = waitingQueue.shift()!;

    const client1 = clients.get(id1);
    const client2 = clients.get(id2);

    if (client1 && client2) {
      client1.status = "matched";
      client1.partnerId = id2;

      client2.status = "matched";
      client2.partnerId = id1;

      // Notify clients
      sendToClient(id1, { type: "status", status: "matched" });
      sendToClient(id1, {
        type: "sys_msg",
        text: "You are now chatting with a random Stranger. Say hello!",
      });

      sendToClient(id2, { type: "status", status: "matched" });
      sendToClient(id2, {
        type: "sys_msg",
        text: "You are now chatting with a random Stranger. Say hello!",
      });
    } else {
      // Put valid ones back if mismatch
      if (client1 && client1.status === "waiting") {
        waitingQueue.unshift(id1);
      }
      if (client2 && client2.status === "waiting") {
        waitingQueue.unshift(id2);
      }
    }
  }
}

wss.on("connection", (ws: WebSocket) => {
  const clientId = generateId();
  const clientInfo: ChatClient = {
    id: clientId,
    ws,
    status: "idle",
    partnerId: null,
    isAlive: true,
  };

  clients.set(clientId, clientInfo);

  // Send greeting details
  ws.send(
    JSON.stringify({
      type: "welcome",
      id: clientId,
      onlineCount: clients.size,
    }),
  );

  broadcastStats();

  ws.on("pong", () => {
    clientInfo.isAlive = true;
  });

  ws.on("message", (rawMessage) => {
    try {
      const message = JSON.parse(rawMessage.toString());

      switch (message.type) {
        case "start": {
          leaveChat(clientId, true);

          clientInfo.status = "waiting";
          waitingQueue.push(clientId);

          ws.send(JSON.stringify({ type: "status", status: "waiting" }));
          ws.send(
            JSON.stringify({
              type: "sys_msg",
              text: "Looking for a stranger... Please wait.",
            }),
          );

          attemptMatching();
          break;
        }

        case "leave": {
          leaveChat(clientId, true);
          break;
        }

        case "message": {
          if (clientInfo.status === "matched" && clientInfo.partnerId) {
            const partnerId = clientInfo.partnerId;
            const text = message.text?.trim();
            if (text) {
              const msgId = generateId();
              const timestamp = Date.now();

              // Echo back to sender
              ws.send(
                JSON.stringify({
                  type: "message",
                  id: msgId,
                  text,
                  sender: "you",
                  timestamp,
                }),
              );

              // Forward to partner
              sendToClient(partnerId, {
                type: "message",
                id: msgId,
                text,
                sender: "stranger",
                timestamp,
              });

              // Stop partner's typing status
              sendToClient(partnerId, {
                type: "typing",
                typing: false,
              });
            }
          }
          break;
        }

        case "typing": {
          if (clientInfo.status === "matched" && clientInfo.partnerId) {
            sendToClient(clientInfo.partnerId, {
              type: "typing",
              typing: !!message.typing,
            });
          }
          break;
        }
      }
    } catch (e) {
      console.error("Error handling message:", e);
    }
  });

  ws.on("close", () => {
    leaveChat(clientId, true);
    clients.delete(clientId);
    broadcastStats();
  });

  ws.on("error", (err) => {
    console.error(`Socket error client ${clientId}:`, err);
    leaveChat(clientId, true);
    clients.delete(clientId);
    broadcastStats();
  });
});

// Periodic ping/pong alive test
const pingInterval = setInterval(() => {
  clients.forEach((client, id) => {
    if (!client.isAlive) {
      client.ws.terminate();
      leaveChat(id, true);
      clients.delete(id);
      broadcastStats();
      return;
    }
    client.isAlive = false;
    client.ws.ping();
  });
}, 15000);

wss.on("close", () => {
  clearInterval(pingInterval);
});

// Upgrade HTTP server to WebSockets
server.on("upgrade", (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, request);
  });
});

// API routes can go here if needed, none required for this basic MVP
app.get("/api/health", (req, res) => {
  res.json({ status: "alive", clients: clients.size, waiting: waitingQueue.length });
});

// Set up server listening and Vite integration
async function run() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server starting on http://0.0.0.0:${PORT}`);
  });
}

run().catch((err) => {
  console.error("Failed to run app server", err);
});
