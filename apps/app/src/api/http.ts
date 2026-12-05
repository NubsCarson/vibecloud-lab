export class ApiHttpError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(status: number, message: string, payload?: unknown) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
    this.payload = payload;
  }
}

async function parseBodySafe(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { message: text };
  }
}

function extractErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    if (typeof obj.message === "string" && obj.message.length > 0) return obj.message;
    if (typeof obj.error === "string" && obj.error.length > 0) return obj.error;
  }
  return `Request failed with status ${status}`;
}

export async function requestJson<T>(
  fetchFn: typeof fetch,
  url: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const response = await fetchFn(url, {
    credentials: "same-origin",
    ...init,
    headers,
  });
  if (!response.ok) {
    const payload = await parseBodySafe(response);
    throw new ApiHttpError(response.status, extractErrorMessage(payload, response.status), payload);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export function unwrapArray<T>(data: unknown, key: string): readonly T[] {
  if (Array.isArray(data)) return data as readonly T[];
  if (data && typeof data === "object" && key in data) {
    const candidate = (data as Record<string, unknown>)[key];
    if (Array.isArray(candidate)) return candidate as readonly T[];
  }
  return [];
}

export function unwrapObject<T>(data: unknown, key: string): T {
  if (data && typeof data === "object" && key in data) {
    return (data as Record<string, unknown>)[key] as T;
  }
  return data as T;
}
