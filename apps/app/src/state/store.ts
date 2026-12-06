import type { AgentVendor, RealtimeEvent } from "@repo/contracts";
import { createVibeCloudApiClient, type VibeCloudApiClient } from "../api/client.ts";
import { createOrgAndAdminActions } from "./org-actions.ts";
import { buildVibeHash, parseVibeRoute, shellOfScreen } from "./routing.ts";
import {
  activeProjectOf,
  DEFAULT_AUTH,
  DEFAULT_PROJECT_DATA,
  mayPermission,
  resolveProjectId,
  type DrawerKind,
  type PasskeyStepUpRequest,
  type ThemePreference,
  type VibeCloudSnapshot,
  type VibeCloudStore,
} from "./types.ts";
import { createWorkspaceActions, loadProjectWorkspaceData } from "./workspace-actions.ts";

export {
  activeProjectOf,
  DEFAULT_AUTH,
  DEFAULT_PROJECT_DATA,
  mayPermission,
  type DrawerKind,
  type PasskeyStepUpRequest,
  type ProjectWorkspaceState,
  type ScreenProps,
  type ThemePreference,
  type VibeCloudSnapshot,
  type VibeCloudStore,
} from "./types.ts";
export { buildVibeHash, parseVibeRoute, shellOfScreen, type ParsedRoute, type RouteScreen, type ShellKind } from "./routing.ts";

function resolveTheme(pref: ThemePreference): "light" | "dark" {
  if (pref === "light" || pref === "dark") return pref;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

function applyTheme(pref: ThemePreference): "light" | "dark" {
  const resolved = resolveTheme(pref);
  if (typeof document !== "undefined") {
    document.documentElement.classList.remove("light", "dark");
    if (pref === "light") document.documentElement.classList.add("light");
    if (pref === "dark") document.documentElement.classList.add("dark");
  }
  return resolved;
}

function readCurrentRoute() {
  if (typeof window === "undefined") {
    return parseVibeRoute("#home");
  }
  return parseVibeRoute(window.location.hash, window.location.pathname, window.location.search);
}

function createInitialSnapshot(): VibeCloudSnapshot {
  const saved = typeof window !== "undefined" ? window.localStorage.getItem("vc_theme") : null;
  const theme: ThemePreference = saved === "light" || saved === "dark" ? saved : "system";
  return {
    initialized: false,
    busy: false,
    route: readCurrentRoute(),
    health: null,
    auth: DEFAULT_AUTH,
    homePrompt: "",
    projects: [],
    deletedProjects: [],
    activeProjectId: null,
    projectData: DEFAULT_PROJECT_DATA,
    billing: null,
    org: null,
    members: [],
    invites: [],
    activity: [],
    agents: [],
    approvals: [],
    prefs: null,
    sessions: [],
    adminOrgs: [],
    adminDealKeys: [],
    adminCleanup: [],
    clientReview: null,
    reconnecting: false,
    activeDrawer: null,
    passkeyModal: null,
    theme,
    resolvedTheme: applyTheme(theme),
    toast: null,
    errorAlert: null,
  };
}

function createAuthActions(
  api: VibeCloudApiClient,
  getState: () => VibeCloudSnapshot,
  setState: (patch: Partial<VibeCloudSnapshot>) => void,
  refreshAll: () => Promise<void>,
  navigate: VibeCloudStore["navigate"],
) {
  const afterSignIn = async (auth: VibeCloudSnapshot["auth"], message: string): Promise<void> => {
    setState({ auth, busy: false, toast: message });
    await refreshAll();
    const cur = getState();
    if (cur.homePrompt.trim().length > 0 && mayPermission(cur, "Build")) {
      navigate("projects");
      return;
    }
    if (cur.route.screen === "signin" || cur.route.screen === "home") {
      navigate("projects");
    }
  };

  return {
    startDemoSession: async (): Promise<void> => {
      setState({ busy: true, errorAlert: null });
      try {
        const auth = await api.startDemoSession();
        await afterSignIn(auth, "Entered Tidewater Studio sandbox");
      } catch (err) {
        setState({ busy: false, errorAlert: err instanceof Error ? err.message : "Sandbox login failed" });
      }
    },
    switchDemoRole: async (role: "Owner" | "Admin" | "Developer" | "Billing" | "Staff"): Promise<void> => {
      setState({ busy: true, errorAlert: null });
      try {
        const auth = await api.switchDemoRole(role);
        setState({ auth, busy: false, toast: `Switched view to ${role}` });
        await refreshAll();
        const cur = getState();
        if (cur.route.screen === "usage" && !mayPermission(cur, "SeeUsage")) {
          navigate("projects");
        } else if (cur.route.screen === "admin" && !cur.auth.user?.isStaff) {
          navigate("projects");
        }
      } catch (err) {
        setState({ busy: false, errorAlert: err instanceof Error ? err.message : "Could not switch role" });
      }
    },
    sendMagicLink: async (email: string) => {
      setState({ busy: true, errorAlert: null });
      try {
        const res = await api.sendMagicLink(email);
        setState({ busy: false, toast: `Check your email (${email})` });
        return res;
      } catch (err) {
        setState({ busy: false, errorAlert: err instanceof Error ? err.message : "Could not send link" });
        return { sent: false };
      }
    },
    verifyMagicLink: async (token: string): Promise<void> => {
      setState({ busy: true, errorAlert: null });
      try {
        const auth = await api.verifyMagicLink(token);
        await afterSignIn(auth, "Signed in with magic email link");
      } catch (err) {
        setState({ busy: false, errorAlert: err instanceof Error ? err.message : "Magic link invalid or expired" });
      }
    },
    signInWithPasskey: async (credId?: string): Promise<void> => {
      setState({ busy: true, errorAlert: null });
      try {
        const auth = await api.verifyPasskey(credId);
        await afterSignIn(auth, "Signed in with passkey");
      } catch (err) {
        setState({ busy: false, errorAlert: err instanceof Error ? err.message : "Passkey sign-in failed" });
      }
    },
    registerPasskey: async (label: string): Promise<void> => {
      setState({ busy: true, errorAlert: null });
      try {
        const pk = await api.registerPasskey(label);
        const cur = getState();
        setState({
          auth: { ...cur.auth, passkeys: [...cur.auth.passkeys, pk] },
          busy: false,
          toast: `Registered passkey "${pk.label}"`,
        });
      } catch (err) {
        setState({ busy: false, errorAlert: err instanceof Error ? err.message : "Could not register passkey" });
      }
    },
    logout: async (): Promise<void> => {
      setState({ busy: true });
      await api.logout().catch(() => undefined);
      setState({
        ...createInitialSnapshot(),
        initialized: true,
        theme: getState().theme,
        resolvedTheme: getState().resolvedTheme,
        toast: "Signed out",
      });
      navigate("home");
    },
    confirmDeviceCode: async (userCode: string, agent?: AgentVendor) => {
      setState({ busy: true, errorAlert: null });
      try {
        const res = await api.confirmDeviceCode(userCode, agent);
        setState({ busy: false, toast: res.message });
        return res;
      } catch (err) {
        const message = err instanceof Error ? err.message : "That code is wrong or expired";
        setState({ busy: false, errorAlert: message });
        return { ok: false, message };
      }
    },
  };
}

export function createVibeCloudStore(
  api: VibeCloudApiClient = createVibeCloudApiClient(),
  options?: { readonly autoHydrate?: boolean; readonly enableSse?: boolean },
): VibeCloudStore {
  const listeners = new Set<() => void>();
  let hydrated = false;
  let eventSource: EventSource | null = null;
  let state = createInitialSnapshot();

  const setState = (patch: Partial<VibeCloudSnapshot>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  const applyRouteSync = (
    nextRoute: ReturnType<typeof parseVibeRoute>,
    explicitProjectId?: string | null,
  ) => {
    const requestedProject = explicitProjectId ?? nextRoute.projectId;
    const resolvedProjectId =
      resolveProjectId(state.projects, requestedProject) ??
      requestedProject ??
      resolveProjectId(state.projects, state.activeProjectId) ??
      state.activeProjectId;
    const projectChanged = resolvedProjectId !== state.activeProjectId;
    setState({
      route: nextRoute,
      activeProjectId: resolvedProjectId,
      activeDrawer: null,
      ...(projectChanged ? { projectData: DEFAULT_PROJECT_DATA } : {}),
    });
    if (nextRoute.screen === "review" && nextRoute.token) {
      void workspaceActions.loadClientReview(nextRoute.token);
    } else if (
      shellOfScreen(nextRoute.screen) === "project" &&
      resolvedProjectId &&
      state.auth.authenticated
    ) {
      void loadProjectWorkspaceData(api, workspaceAccess, resolvedProjectId);
    } else if (nextRoute.screen === "admin" && state.auth.user?.isStaff) {
      void orgActions.refreshAdmin();
    } else if (nextRoute.screen === "prefs" && state.auth.authenticated) {
      void orgActions.refreshPrefs();
    }
  };

  const navigate: VibeCloudStore["navigate"] = (screen, navOpts) => {
    const nextHash = buildVibeHash(screen, navOpts);
    if (typeof window !== "undefined" && window.location.hash !== nextHash) {
      window.history.pushState({}, "", nextHash);
    }
    applyRouteSync(parseVibeRoute(nextHash), navOpts?.projectId);
  };

  const refreshAll = async (): Promise<void> => {
    if (!state.auth.authenticated) return;
    const includeActivity = mayPermission(state, "ReadRecord");
    const [projectsRes, deletedRes, billingRes, orgRes, agentsRes, approvalsRes, prefsRes] =
      await Promise.allSettled([
        api.listProjects(),
        api.listDeletedProjects(),
        mayPermission(state, "SeeUsage") ? api.getBillingSummary() : Promise.resolve(null),
        api.getOrgDetails({ includeActivity }),
        api.listAgents(),
        api.listApprovals(),
        api.getPrefs(),
      ]);

    const projects = projectsRes.status === "fulfilled" ? projectsRes.value : state.projects;
    const activeProjectId =
      resolveProjectId(projects, state.route.projectId) ??
      resolveProjectId(projects, state.activeProjectId) ??
      projects[0]?.id ??
      null;
    const orgDetails = orgRes.status === "fulfilled" ? orgRes.value : null;
    const prefsData = prefsRes.status === "fulfilled" ? prefsRes.value : null;

    setState({
      projects,
      deletedProjects: deletedRes.status === "fulfilled" ? deletedRes.value : state.deletedProjects,
      activeProjectId,
      billing: billingRes.status === "fulfilled" ? billingRes.value : null,
      org: orgDetails?.org ?? state.org,
      members: orgDetails?.members ?? state.members,
      invites: orgDetails?.invites ?? state.invites,
      activity: includeActivity ? (orgDetails?.activity ?? state.activity) : [],
      agents: agentsRes.status === "fulfilled" ? agentsRes.value : state.agents,
      approvals: approvalsRes.status === "fulfilled" ? approvalsRes.value : state.approvals,
      prefs: prefsData?.prefs ?? state.prefs,
      sessions: prefsData?.sessions ?? state.sessions,
    });

    if (activeProjectId) {
      await loadProjectWorkspaceData(api, workspaceAccess, activeProjectId);
    }
    if (state.auth.user?.isStaff) {
      await orgActions.refreshAdmin();
    }
  };

  const orgActions = createOrgAndAdminActions(api, { getState: () => state, setState, refreshAll });
  const workspaceAccess = {
    getState: () => state,
    setState,
    navigate,
    refreshApprovals: orgActions.refreshApprovals,
    refreshBilling: orgActions.refreshBilling,
  };
  const workspaceActions = createWorkspaceActions(api, workspaceAccess);
  const authActions = createAuthActions(api, () => state, setState, refreshAll, navigate);

  const connectSse = () => {
    if (options?.enableSse === false || typeof EventSource === "undefined" || eventSource) return;
    const es = new EventSource("/api/events");
    eventSource = es;
    es.onopen = () => setState({ reconnecting: false });
    es.onerror = () => setState({ reconnecting: true });
    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as RealtimeEvent;
        if (parsed.type === "approval_updated") void orgActions.refreshApprovals();
        if (parsed.type === "billing_updated") void orgActions.refreshBilling();
        if (parsed.type === "thread_updated" || parsed.type === "check_updated" || parsed.type === "deployment_updated") {
          const active = activeProjectOf(state);
          if (active) void loadProjectWorkspaceData(api, workspaceAccess, active.id);
        }
      } catch {
        return;
      }
    };
  };

  const hydrate = async (): Promise<void> => {
    try {
      const [health, auth] = await Promise.all([api.getHealth(), api.getAuthMe().catch(() => DEFAULT_AUTH)]);
      setState({ health, auth, initialized: true });
      if (state.route.screen === "review" && state.route.token) {
        await workspaceActions.loadClientReview(state.route.token);
      }
      if (auth.authenticated) {
        await refreshAll();
        connectSse();
      }
    } catch {
      setState({ initialized: true, auth: DEFAULT_AUTH });
    }
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      const isFirst = listeners.size === 1;
      const onRouteChange = () => {
        applyRouteSync(readCurrentRoute());
      };
      if (isFirst && typeof window !== "undefined") {
        window.addEventListener("hashchange", onRouteChange);
        window.addEventListener("popstate", onRouteChange);
      }
      if (!hydrated && options?.autoHydrate !== false) {
        hydrated = true;
        void hydrate();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          if (typeof window !== "undefined") {
            window.removeEventListener("hashchange", onRouteChange);
            window.removeEventListener("popstate", onRouteChange);
          }
          eventSource?.close();
          eventSource = null;
        }
      };
    },
    getSnapshot: () => state,
    hydrate,
    navigate,
    setHomePrompt: (homePrompt) => setState({ homePrompt }),
    setTheme: (theme) => {
      if (typeof window !== "undefined") window.localStorage.setItem("vc_theme", theme);
      setState({ theme, resolvedTheme: applyTheme(theme) });
    },
    setDrawer: (drawer: DrawerKind) => setState({ activeDrawer: drawer }),
    clearNotice: () => setState({ toast: null, errorAlert: null }),
    setReconnecting: (reconnecting) => setState({ reconnecting }),
    openPasskeyStepUp: (req: PasskeyStepUpRequest) => setState({ passkeyModal: req }),
    closePasskeyStepUp: () => setState({ passkeyModal: null }),
    confirmPasskeyStepUp: async () => {
      const modal = state.passkeyModal;
      if (!modal) return;
      setState({ passkeyModal: null, busy: true });
      try {
        await modal.onConfirm(true);
      } finally {
        setState({ busy: false });
      }
    },
    refreshAll,
    ...authActions,
    ...workspaceActions,
    ...orgActions,
  };
}
