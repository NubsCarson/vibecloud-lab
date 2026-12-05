import http from "node:http";
import { VIBECLOUD_API_PORT } from "@repo/contracts";
import { createApiApp } from "./app.ts";

const rawPort = Number(process.env.API_PORT ?? process.env.PORT ?? VIBECLOUD_API_PORT);
const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort < 65536 ? rawPort : VIBECLOUD_API_PORT;
const app = createApiApp(port);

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
    const response = await app.handle(
      new Request(url, {
        method,
        headers,
        ...(body ? { body } : {}),
      }),
    );
    res.statusCode = response.status;
    response.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    const out = Buffer.from(await response.arrayBuffer());
    res.end(out);
  })();
});

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`vibecloud-api listening on http://127.0.0.1:${String(port)}\n`);
});
