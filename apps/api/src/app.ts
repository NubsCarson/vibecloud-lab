import { VIBECLOUD_API_PORT, type HealthResponse } from "@repo/contracts";

export interface ApiApp {
  readonly port: number;
  readonly health: () => HealthResponse;
  handle(request: Request): Promise<Response>;
}

export function createApiApp(port = VIBECLOUD_API_PORT): ApiApp {
  const health = (): HealthResponse => ({
    ok: true,
    service: "vibecloud-api",
    version: "0.1.0",
    port,
  });

  return {
    port,
    health,
    handle(request: Request): Promise<Response> {
      const url = new URL(request.url);
      if (url.pathname === "/api/health" && request.method.toUpperCase() === "GET") {
        return Promise.resolve(
          new Response(JSON.stringify(health()), {
            status: 200,
            headers: {
              "content-type": "application/json; charset=utf-8",
              "cache-control": "no-store",
              "x-content-type-options": "nosniff",
            },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ error: "Not found" }), {
          status: 404,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
          },
        }),
      );
    },
  };
}
