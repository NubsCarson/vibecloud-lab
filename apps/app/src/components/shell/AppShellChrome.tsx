import type { ReactNode } from "react";
import {
  AlertTriangle,
  Bell,
  Cloud,
  Cpu,
  CreditCard,
  FolderGit2,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Shield,
  SlidersHorizontal,
  Sun,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { Alert, Badge, Button, Popover, Progress, Separator, StatusDot } from "@repo/ui";
import {
  activeProjectOf,
  mayPermission,
  shellOfScreen,
  type RouteScreen,
  type ThemePreference,
  type VibeCloudSnapshot,
  type VibeCloudStore,
} from "../../state/store.ts";
import { AppDrawers } from "./AppDrawers.tsx";
import { formatUsd, initialsOf } from "./format.ts";
import { PasskeyStepUpModal } from "./PasskeyStepUpModal.tsx";

export interface ShellWrapperProps {
  readonly snapshot: VibeCloudSnapshot;
  readonly store: VibeCloudStore;
  readonly children: ReactNode;
}

function nextTheme(current: ThemePreference): ThemePreference {
  if (current === "light") return "dark";
  if (current === "dark") return "system";
  return "light";
}

function screenHeading(screen: RouteScreen): string {
  if (screen === "projects") return "Projects";
  if (screen === "agents") return "Agents";
  if (screen === "usage") return "Billing & Usage";
  if (screen === "team") return "Team";
  if (screen === "prefs") return "Account";
  if (screen === "admin") return "Staff Console";
  if (screen === "settings") return "Project Settings";
  return "VibeCloud";
}

export function PublicShell({ snapshot, store, children }: ShellWrapperProps) {
  const { auth, route, theme, resolvedTheme } = snapshot;

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-border bg-card/90 px-4 backdrop-blur-sm sm:px-6">
        <button
          type="button"
          onClick={() => store.navigate("home")}
          className="flex cursor-pointer items-center gap-2 text-sm font-semibold tracking-tight text-foreground"
        >
          <span className="inline-flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Cloud className="size-3.5" aria-hidden="true" />
          </span>
          <span>VibeCloud</span>
        </button>

        <nav aria-label="Public navigation" className="flex items-center gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => store.navigate("pricing")}
            aria-current={route.screen === "pricing" ? "page" : undefined}
            className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
          >
            Pricing
          </button>
          <button
            type="button"
            onClick={() => store.navigate("connect")}
            aria-current={route.screen === "connect" ? "page" : undefined}
            className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
          >
            Use your agent
          </button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Switch theme (currently ${theme})`}
            onClick={() => store.setTheme(nextTheme(theme))}
          >
            {resolvedTheme === "dark" ? (
              <Sun className="size-4" aria-hidden="true" />
            ) : (
              <Moon className="size-4" aria-hidden="true" />
            )}
          </Button>
          {auth.authenticated ? (
            <Button variant="primary" size="sm" onClick={() => store.navigate("projects")}>
              Open Projects
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => store.navigate("signin")}>
              Sign in
            </Button>
          )}
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </main>
    </div>
  );
}

function LeftRail({ snapshot, store }: { readonly snapshot: VibeCloudSnapshot; readonly store: VibeCloudStore }) {
  const { auth, org, projects, billing, route } = snapshot;
  const activeProject = activeProjectOf(snapshot);
  const canSeeUsage = mayPermission(snapshot, "SeeUsage");
  const canBuild = mayPermission(snapshot, "Build");
  const canSeeTeam =
    mayPermission(snapshot, "ReadRecord") || auth.role === "Owner" || auth.role === "Admin";
  const capCents = billing?.cap.orgCapCents ?? 5000;
  const spentCents = billing?.cap.orgSpentCents ?? billing?.wallet.spentCents ?? 0;
  const fundsCents =
    (billing?.wallet.trialCents ?? 0) +
    (billing?.wallet.includedCents ?? 0) +
    (billing?.wallet.balanceCents ?? 0);

  return (
    <aside
      aria-label="Workspace navigation"
      className="flex h-full w-60 shrink-0 flex-col justify-between gap-4 border-r border-border bg-card px-2.5 py-3.5"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
        <div className="flex items-center justify-between gap-2 px-2">
          <button
            type="button"
            onClick={() => store.navigate("projects")}
            className="flex min-w-0 cursor-pointer items-center gap-2 text-left"
          >
            <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Cloud className="size-3.5" aria-hidden="true" />
            </span>
            <span className="truncate text-sm font-semibold tracking-tight text-foreground">
              {org?.name ?? auth.activeOrg?.name ?? "VibeCloud"}
            </span>
          </button>
          {auth.role && (
            <Badge variant="outline" className="text-xs">
              {auth.role}
            </Badge>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="text-xs font-medium text-muted-foreground">Projects</span>
            {canBuild && (
              <button
                type="button"
                aria-label="New project"
                onClick={() => store.navigate("projects")}
                className="inline-flex size-5 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Plus className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          {projects.map((project) => {
            const isActive =
              shellOfScreen(route.screen) === "project" && activeProject?.id === project.id;
            return (
              <button
                key={project.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => void store.selectProject(project.id, "chat")}
                className={
                  isActive
                    ? "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md bg-accent px-2 py-1.5 text-left text-xs font-medium text-foreground"
                    : "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs text-foreground hover:bg-muted"
                }
              >
                <span className="flex min-w-0 items-center gap-2">
                  <StatusDot tone={project.spine.chat.tone} />
                  <span className="truncate">{project.name}</span>
                </span>
                {project.runningCount > 0 && (
                  <span className="font-mono text-xs text-brand" data-num="">
                    {project.runningCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <nav aria-label="Organization navigation" className="flex flex-col gap-0.5">
          <button
            type="button"
            aria-current={route.screen === "projects" ? "page" : undefined}
            onClick={() => store.navigate("projects")}
            className={
              route.screen === "projects"
                ? "flex w-full cursor-pointer items-center gap-2 rounded-md bg-accent px-2 py-1.5 text-xs font-medium text-foreground"
                : "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-foreground hover:bg-muted"
            }
          >
            <FolderGit2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>All Projects</span>
          </button>

          {canBuild && (
            <button
              type="button"
              aria-current={route.screen === "agents" ? "page" : undefined}
              onClick={() => store.navigate("agents")}
              className={
                route.screen === "agents"
                  ? "flex w-full cursor-pointer items-center gap-2 rounded-md bg-accent px-2 py-1.5 text-xs font-medium text-foreground"
                  : "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-foreground hover:bg-muted"
              }
            >
              <Cpu className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>Agents</span>
            </button>
          )}

          {canSeeUsage && (
            <button
              type="button"
              aria-current={route.screen === "usage" ? "page" : undefined}
              onClick={() => store.navigate("usage")}
              className={
                route.screen === "usage"
                  ? "flex w-full cursor-pointer items-center gap-2 rounded-md bg-accent px-2 py-1.5 text-xs font-medium text-foreground"
                  : "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-foreground hover:bg-muted"
              }
            >
              <CreditCard className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>Billing</span>
            </button>
          )}

          {canSeeTeam && (
            <button
              type="button"
              aria-current={route.screen === "team" ? "page" : undefined}
              onClick={() => store.navigate("team")}
              className={
                route.screen === "team"
                  ? "flex w-full cursor-pointer items-center gap-2 rounded-md bg-accent px-2 py-1.5 text-xs font-medium text-foreground"
                  : "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-foreground hover:bg-muted"
              }
            >
              <Users className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>Team</span>
            </button>
          )}

          <button
            type="button"
            aria-current={route.screen === "prefs" ? "page" : undefined}
            onClick={() => store.navigate("prefs")}
            className={
              route.screen === "prefs"
                ? "flex w-full cursor-pointer items-center gap-2 rounded-md bg-accent px-2 py-1.5 text-xs font-medium text-foreground"
                : "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-foreground hover:bg-muted"
            }
          >
            <SlidersHorizontal className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Account</span>
          </button>

          {auth.user?.isStaff && (
            <button
              type="button"
              aria-current={route.screen === "admin" ? "page" : undefined}
              onClick={() => store.navigate("admin")}
              className={
                route.screen === "admin"
                  ? "flex w-full cursor-pointer items-center gap-2 rounded-md bg-accent px-2 py-1.5 text-xs font-medium text-foreground"
                  : "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-foreground hover:bg-muted"
              }
            >
              <Shield className="size-3.5 text-brand" aria-hidden="true" />
              <span>Staff Console</span>
            </button>
          )}
        </nav>
      </div>

      {canSeeUsage && (
        <button
          type="button"
          onClick={() => store.navigate("usage")}
          aria-label="Billing meter"
          className="flex w-full cursor-pointer flex-col gap-2 rounded-lg border border-border bg-background p-3 text-left transition-colors hover:border-input"
        >
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground" data-num="">
              {formatUsd(spentCents)}
            </span>
            <span className="text-muted-foreground" data-num="">
              of {formatUsd(capCents, false)} cap
            </span>
          </div>
          <Progress
            value={spentCents}
            max={Math.max(100, capCents)}
            tone={spentCents >= capCents ? "destructive" : spentCents >= capCents * 0.8 ? "warn" : "default"}
            aria-label="Monthly spend against cap"
          />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Wallet funds</span>
            <span className="font-medium text-foreground" data-num="">
              {formatUsd(fundsCents)}
            </span>
          </div>
        </button>
      )}
    </aside>
  );
}

const SPINE_PLACES: ReadonlyArray<{ readonly screen: "chat" | "prd" | "design" | "ship"; readonly label: string }> = [
  { screen: "chat", label: "Chat" },
  { screen: "prd", label: "PRD" },
  { screen: "design", label: "Design" },
  { screen: "ship", label: "Ship" },
];

const DEMO_ROLES: ReadonlyArray<"Owner" | "Admin" | "Developer" | "Billing" | "Staff"> = [
  "Owner",
  "Admin",
  "Developer",
  "Billing",
  "Staff",
];

function TopbarHeader({
  snapshot,
  store,
  isProjectShell,
}: {
  readonly snapshot: VibeCloudSnapshot;
  readonly store: VibeCloudStore;
  readonly isProjectShell: boolean;
}) {
  const { auth, route, projectData, approvals, theme, resolvedTheme } = snapshot;
  const activeProject = activeProjectOf(snapshot);
  const runningCount = projectData.running.length;
  const pendingApprovalCount = approvals.filter((item) => item.status === "pending").length;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Open navigation menu"
          className="lg:hidden"
          onClick={() => store.setDrawer("rail")}
        >
          <Menu className="size-4" aria-hidden="true" />
        </Button>

        {isProjectShell && activeProject ? (
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden max-w-44 truncate text-sm font-semibold text-foreground sm:inline">
              {activeProject.name}
            </span>
            <nav aria-label="Project places" className="flex items-center gap-1">
              {SPINE_PLACES.map((place) => {
                const active = route.screen === place.screen;
                const spineTone = activeProject.spine[place.screen].tone;
                return (
                  <button
                    key={place.screen}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => store.navigate(place.screen, { projectId: activeProject.id })}
                    className={
                      active
                        ? "inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-accent px-2.5 py-1.5 text-xs font-medium text-foreground"
                        : "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                    }
                  >
                    <StatusDot tone={spineTone} />
                    <span>{place.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                aria-label="Project Settings"
                aria-current={route.screen === "settings" ? "page" : undefined}
                onClick={() => store.navigate("settings", { projectId: activeProject.id })}
                className={
                  route.screen === "settings"
                    ? "inline-flex cursor-pointer items-center rounded-md bg-accent p-1.5 text-foreground"
                    : "inline-flex cursor-pointer items-center rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                }
              >
                <Settings className="size-3.5" aria-hidden="true" />
              </button>
            </nav>
          </div>
        ) : (
          <h1 className="truncate text-base font-semibold tracking-tight text-foreground">
            {screenHeading(route.screen)}
          </h1>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {runningCount > 0 && (
          <Button variant="outline" size="sm" onClick={() => store.setDrawer("running")}>
            <StatusDot tone="run" />
            <span data-num="">{runningCount} running</span>
          </Button>
        )}

        <Button
          variant="ghost"
          size="sm"
          aria-label={`Waiting on you (${pendingApprovalCount})`}
          onClick={() => store.setDrawer("bell")}
        >
          <Bell className="size-4" aria-hidden="true" />
          {pendingApprovalCount > 0 && (
            <Badge variant="warn" data-num="">
              {pendingApprovalCount}
            </Badge>
          )}
        </Button>

        <Popover
          trigger={({ toggle }) => (
            <Button
              variant="ghost"
              size="sm"
              aria-label="Account and sandbox role menu"
              onClick={toggle}
            >
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-accent text-xs font-semibold text-foreground">
                {initialsOf(auth.user?.name ?? "VC")}
              </span>
            </Button>
          )}
        >
          {({ close }) => (
            <div className="flex flex-col gap-1 p-1 text-xs">
              <div className="px-2 py-1">
                <div className="font-semibold text-foreground">{auth.user?.name ?? "Member"}</div>
                <div className="truncate text-muted-foreground">{auth.user?.email}</div>
              </div>
              <Separator />
              {auth.isDemo && (
                <>
                  <div className="px-2 pt-1 text-xs font-medium text-muted-foreground">
                    Sandbox role
                  </div>
                  {DEMO_ROLES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        close();
                        void store.switchDemoRole(r);
                      }}
                      className={
                        auth.role === r || (r === "Staff" && auth.user?.isStaff)
                          ? "flex w-full cursor-pointer items-center justify-between rounded-md bg-accent px-2 py-1.5 text-left font-medium text-foreground"
                          : "flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-foreground hover:bg-muted"
                      }
                    >
                      <span>{r}</span>
                    </button>
                  ))}
                  <Separator />
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  store.setTheme(nextTheme(theme));
                  close();
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-foreground hover:bg-muted"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="size-3.5" aria-hidden="true" />
                ) : (
                  <Moon className="size-3.5" aria-hidden="true" />
                )}
                <span>Theme: {theme}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  close();
                  void store.logout();
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-destructive hover:bg-muted"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </Popover>
      </div>
    </header>
  );
}

export function WorkspaceShell({ snapshot, store, children }: ShellWrapperProps) {
  const { auth, route, org, reconnecting, activeDrawer, toast, errorAlert } = snapshot;
  const activeProject = activeProjectOf(snapshot);
  const isProjectShell = shellOfScreen(route.screen) === "project";

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <div className="hidden lg:block">
        <LeftRail snapshot={snapshot} store={store} />
      </div>

      {activeDrawer === "rail" && (
        <div
          className="fixed inset-0 z-50 flex bg-foreground/35 lg:hidden"
          onClick={(event) => {
            if (event.target === event.currentTarget) store.setDrawer(null);
          }}
        >
          <LeftRail snapshot={snapshot} store={store} />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopbarHeader snapshot={snapshot} store={store} isProjectShell={isProjectShell} />

        {reconnecting && (
          <div
            role="status"
            className="flex items-center gap-2 border-b border-border bg-warn/10 px-4 py-1.5 text-xs font-medium text-warn"
          >
            <WifiOff className="size-3.5" aria-hidden="true" />
            <span>Reconnecting to live updates...</span>
          </div>
        )}

        {auth.supportViewOrgId && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 border-b border-border bg-info/10 px-4 py-1.5 text-xs font-medium text-info"
          >
            <span>Read-only Staff Support View active (logged in Team Activity)</span>
            <Button variant="ghost" size="sm" onClick={() => store.navigate("admin")}>
              Back to Staff Console
            </Button>
          </div>
        )}

        {org?.suspended && (
          <div
            role="alert"
            className="flex items-center gap-2 border-b border-border bg-destructive/10 px-4 py-2 text-xs font-medium text-destructive"
          >
            <AlertTriangle className="size-3.5" aria-hidden="true" />
            <span>
              Organization suspended — builds and sessions are halted while production stays up.
            </span>
          </div>
        )}

        {(errorAlert || toast) && (
          <div className="border-b border-border bg-background px-4 py-2">
            <Alert
              variant={errorAlert ? "destructive" : "ok"}
              className="mx-auto flex max-w-5xl items-center justify-between gap-2 py-1.5 text-xs"
            >
              <span>{errorAlert ?? toast}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => store.clearNotice()}
                className="inline-flex size-5 cursor-pointer items-center justify-center rounded-sm hover:bg-muted"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </Alert>
          </div>
        )}

        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">{children}</div>
        </main>

        {isProjectShell && activeProject && (
          <nav
            data-tabbar=""
            aria-label="Mobile project navigation"
            className="flex shrink-0 border-t border-border bg-card md:hidden"
          >
            {SPINE_PLACES.map((place) => {
              const active = route.screen === place.screen;
              return (
                <button
                  key={place.screen}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => store.navigate(place.screen, { projectId: activeProject.id })}
                  className={
                    active
                      ? "flex flex-1 cursor-pointer flex-col items-center gap-0.5 py-2 text-xs font-semibold text-foreground"
                      : "flex flex-1 cursor-pointer flex-col items-center gap-0.5 py-2 text-xs text-muted-foreground"
                  }
                >
                  <StatusDot tone={activeProject.spine[place.screen].tone} />
                  <span>{place.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      <AppDrawers snapshot={snapshot} store={store} />
      <PasskeyStepUpModal snapshot={snapshot} store={store} />
    </div>
  );
}
