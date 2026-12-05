export type RouteScreen =
  | "home"
  | "pricing"
  | "signin"
  | "connect"
  | "start"
  | "closed"
  | "projects"
  | "chat"
  | "prd"
  | "design"
  | "ship"
  | "settings"
  | "review"
  | "agents"
  | "usage"
  | "team"
  | "prefs"
  | "admin";

export type ShellKind = "public" | "app" | "project" | "bare";

export interface ParsedRoute {
  readonly screen: RouteScreen;
  readonly sub: string | null;
  readonly token: string | null;
  readonly projectId: string | null;
  readonly params: Readonly<Record<string, string>>;
}

const VALID_SCREENS = new Set<RouteScreen>([
  "home",
  "pricing",
  "signin",
  "connect",
  "start",
  "closed",
  "projects",
  "chat",
  "prd",
  "design",
  "ship",
  "settings",
  "review",
  "agents",
  "usage",
  "team",
  "prefs",
  "admin",
]);

export function shellOfScreen(screen: RouteScreen): ShellKind {
  if (screen === "review") return "bare";
  if (
    screen === "home" ||
    screen === "pricing" ||
    screen === "signin" ||
    screen === "connect" ||
    screen === "start" ||
    screen === "closed"
  ) {
    return "public";
  }
  if (
    screen === "chat" ||
    screen === "prd" ||
    screen === "design" ||
    screen === "ship" ||
    screen === "settings"
  ) {
    return "project";
  }
  return "app";
}

function parseQuery(rawQuery: string): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!rawQuery) return out;
  const search = new URLSearchParams(rawQuery);
  search.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

export function parseVibeRoute(
  hash: string,
  pathname = "/",
  search = "",
): ParsedRoute {
  const cleanHash = hash.replace(/^#\/?/, "");
  const source = cleanHash.length > 0 ? cleanHash : pathname.replace(/^\/+/, "");
  const [pathPart = "", hashQuery = ""] = source.split("?");
  const queryText = hashQuery || search.replace(/^\?/, "");
  const params = parseQuery(queryText);
  const segments = pathPart.split("/").filter((part) => part.length > 0);
  const first = (segments[0] ?? "home").toLowerCase();

  if (first === "review") {
    return {
      screen: "review",
      sub: null,
      token: segments[1] ? decodeURIComponent(segments[1]) : params.token ?? "astoria-7fk2",
      projectId: params.project ?? null,
      params,
    };
  }

  if (first === "p" && segments[1]) {
    const projectId = decodeURIComponent(segments[1]);
    const maybeScreen = (segments[2] ?? "chat").toLowerCase() as RouteScreen;
    const screen: RouteScreen = VALID_SCREENS.has(maybeScreen) ? maybeScreen : "chat";
    return {
      screen,
      sub: segments[3] ? decodeURIComponent(segments[3]) : null,
      token: null,
      projectId,
      params,
    };
  }

  const screen: RouteScreen = VALID_SCREENS.has(first as RouteScreen)
    ? (first as RouteScreen)
    : "home";
  const sub = segments[1] ? decodeURIComponent(segments[1]) : null;
  return {
    screen,
    sub,
    token: null,
    projectId: params.project ?? null,
    params,
  };
}

export function buildVibeHash(
  screen: RouteScreen,
  options?: {
    readonly sub?: string | null;
    readonly token?: string | null;
    readonly projectId?: string | null;
    readonly params?: Readonly<Record<string, string>>;
  },
): string {
  const query = new URLSearchParams();
  if (options?.params) {
    for (const [k, v] of Object.entries(options.params)) {
      if (v) query.set(k, v);
    }
  }
  if (options?.projectId && shellOfScreen(screen) === "project") {
    query.set("project", options.projectId);
  }
  const qs = query.toString();
  const suffix = qs ? `?${qs}` : "";

  if (screen === "review") {
    const tok = encodeURIComponent(options?.token ?? "astoria-7fk2");
    return `#review/${tok}${suffix}`;
  }
  if (options?.sub) {
    return `#${screen}/${encodeURIComponent(options.sub)}${suffix}`;
  }
  return `#${screen}${suffix}`;
}
