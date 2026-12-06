import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { VIBECLOUD_API_PORT } from "@repo/contracts";
import { createVibeCloudApiApp } from "./app.ts";

function loadRepoEnvFiles(repoRoot: string): void {
  for (const fileName of [".env.local", ".env"]) {
    const envPath = path.join(repoRoot, fileName);
    if (fs.existsSync(envPath)) {
      try {
        process.loadEnvFile(envPath);
      } catch {
        continue;
      }
    }
  }
}

loadRepoEnvFiles(path.resolve(import.meta.dirname, "../../.."));

const rawPort = Number(
  process.env.VIBECLOUD_API_PORT ?? process.env.API_PORT ?? process.env.PORT ?? VIBECLOUD_API_PORT,
);
const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort < 65536 ? rawPort : VIBECLOUD_API_PORT;
const app = createVibeCloudApiApp({
  env: {
    ...process.env,
    API_PORT: String(port),
  },
});

async function writeResponseToNode(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  response: Response,
): Promise<void> {
  res.statusCode = response.status;
  const setCookies = response.headers.getSetCookie();
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "set-cookie") {
      res.setHeader(key, value);
    }
  });
  if (setCookies.length > 0) {
    res.setHeader("set-cookie", setCookies);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.toLowerCase().includes("text/event-stream") && response.body) {
    res.flushHeaders();
    const reader = response.body.getReader();
    let closed = false;
    req.on("close", () => {
      closed = true;
      void reader.cancel();
    });
    try {
      for (;;) {
        if (closed) {
          break;
        }
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (value) {
          res.write(Buffer.from(value));
        }
      }
    } finally {
      reader.releaseLock();
      if (!res.writableEnded) {
        res.end();
      }
    }
    return;
  }
  const out = Buffer.from(await response.arrayBuffer());
  res.end(out);
}

const server = http.createServer((req, res) => {
  void (async () => {
    const origin = `http://${req.headers.host ?? `127.0.0.1:${String(port)}`}`;
    const url = new URL(req.url ?? "/", origin);
    const method = (req.method ?? "GET").toUpperCase();
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) {
        for (const entry of value) {
          headers.append(key, entry);
        }
      } else if (typeof value === "string") {
        headers.set(key, value);
      }
    }
    const chunks: Buffer[] = [];
    if (method !== "GET" && method !== "HEAD") {
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
    }
    const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
    const abortController = new AbortController();
    req.on("close", () => {
      abortController.abort();
    });
    const response = await app.handle(
      new Request(url, {
        method,
        headers,
        signal: abortController.signal,
        ...(body ? { body } : {}),
      }),
    );
    await writeResponseToNode(req, res, response);
  })();
});

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`vibecloud-api listening on http://127.0.0.1:${String(port)}\n`);
});
