export interface HttpJsonResponse {
  readonly reachable: boolean;
  readonly ok: boolean;
  readonly status: number;
  readonly data: unknown;
  readonly error?: string;
}

export interface HttpRequestOptions {
  readonly method?: "GET" | "POST" | "HEAD";
  readonly body?: unknown;
  readonly token?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof globalThis.fetch;
}

export async function requestJson(
  url: string,
  options: HttpRequestOptions = {},
): Promise<HttpJsonResponse> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  let serializedBody: string | undefined;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    serializedBody = JSON.stringify(options.body);
  }
  try {
    const response = await fetchFn(url, {
      method: options.method ?? "GET",
      headers,
      body: serializedBody,
      signal: AbortSignal.timeout(options.timeoutMs ?? 2500),
    });
    if (options.method === "HEAD") {
      return {
        reachable: true,
        ok: response.ok,
        status: response.status,
        data: null,
      };
    }
    const text = await response.text();
    let parsed: unknown = null;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { raw: text.slice(0, 240) };
      }
    }
    return {
      reachable: true,
      ok: response.ok,
      status: response.status,
      data: parsed,
      error: response.ok ? undefined : `HTTP ${String(response.status)}`,
    };
  } catch (caught: unknown) {
    const reason = caught instanceof Error ? caught.message : "Network request failed";
    return {
      reachable: false,
      ok: false,
      status: 0,
      data: null,
      error: reason,
    };
  }
}

export function extractHost(urlString: string): string {
  try {
    return new URL(urlString).host;
  } catch {
    return "git.vibecloud.dev";
  }
}
