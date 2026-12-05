import { useSyncExternalStore } from "react";
import { Button, Card, TooltipProvider } from "@repo/ui";
import { PublicShell, WorkspaceShell } from "./components/shell/AppShellChrome.tsx";
import { AdminScreen } from "./screens/Admin.tsx";
import { AgentsScreen } from "./screens/Agents.tsx";
import { ChatScreen } from "./screens/Chat.tsx";
import { ConnectScreen } from "./screens/Connect.tsx";
import { DesignScreen } from "./screens/Design.tsx";
import { HomeScreen } from "./screens/Home.tsx";
import { PrdScreen } from "./screens/Prd.tsx";
import { PrefsScreen } from "./screens/Prefs.tsx";
import { PricingScreen } from "./screens/Pricing.tsx";
import { ProjectsScreen } from "./screens/Projects.tsx";
import { ReviewScreen } from "./screens/Review.tsx";
import { SettingsScreen } from "./screens/Settings.tsx";
import { ShipScreen } from "./screens/Ship.tsx";
import { SignInScreen } from "./screens/SignIn.tsx";
import { TeamScreen } from "./screens/Team.tsx";
import { UsageScreen } from "./screens/Usage.tsx";
import {
  createVibeCloudStore,
  mayPermission,
  shellOfScreen,
  type VibeCloudSnapshot,
  type VibeCloudStore,
} from "./state/store.ts";

let defaultStore: VibeCloudStore | null = null;

function getDefaultStore(): VibeCloudStore {
  if (!defaultStore) {
    defaultStore = createVibeCloudStore();
  }
  return defaultStore;
}

export interface AppProps {
  readonly store?: VibeCloudStore;
}

function renderWorkspaceContent(snapshot: VibeCloudSnapshot, store: VibeCloudStore) {
  const { screen } = snapshot.route;
  if (screen === "chat") return <ChatScreen snapshot={snapshot} store={store} />;
  if (screen === "prd") return <PrdScreen snapshot={snapshot} store={store} />;
  if (screen === "design") return <DesignScreen snapshot={snapshot} store={store} />;
  if (screen === "ship") return <ShipScreen snapshot={snapshot} store={store} />;
  if (screen === "settings") return <SettingsScreen snapshot={snapshot} store={store} />;
  if (screen === "agents") {
    return mayPermission(snapshot, "Build") ? (
      <AgentsScreen snapshot={snapshot} store={store} />
    ) : (
      <ProjectsScreen snapshot={snapshot} store={store} />
    );
  }
  if (screen === "usage") {
    return mayPermission(snapshot, "SeeUsage") ? (
      <UsageScreen snapshot={snapshot} store={store} />
    ) : (
      <ProjectsScreen snapshot={snapshot} store={store} />
    );
  }
  if (screen === "team") return <TeamScreen snapshot={snapshot} store={store} />;
  if (screen === "prefs") return <PrefsScreen snapshot={snapshot} store={store} />;
  if (screen === "admin") {
    return snapshot.auth.user?.isStaff ? (
      <AdminScreen snapshot={snapshot} store={store} />
    ) : (
      <ProjectsScreen snapshot={snapshot} store={store} />
    );
  }
  return <ProjectsScreen snapshot={snapshot} store={store} />;
}

export function App({ store }: AppProps) {
  const activeStore = store ?? getDefaultStore();
  const snapshot = useSyncExternalStore(
    activeStore.subscribe,
    activeStore.getSnapshot,
    activeStore.getSnapshot,
  );
  const { screen } = snapshot.route;
  const shell = shellOfScreen(screen);

  if (shell === "bare") {
    return (
      <TooltipProvider>
        <ReviewScreen snapshot={snapshot} store={activeStore} />
      </TooltipProvider>
    );
  }

  if (shell === "public" || !snapshot.auth.authenticated) {
    return (
      <TooltipProvider>
        <PublicShell snapshot={snapshot} store={activeStore}>
          {screen === "pricing" ? (
            <PricingScreen snapshot={snapshot} store={activeStore} />
          ) : screen === "connect" ? (
            <ConnectScreen snapshot={snapshot} store={activeStore} />
          ) : screen === "signin" || (!snapshot.auth.authenticated && shell !== "public") ? (
            <SignInScreen snapshot={snapshot} store={activeStore} />
          ) : screen === "closed" ? (
            <Card className="mx-auto max-w-lg gap-3 p-6">
              <h1 className="text-lg font-semibold text-foreground">Organization closed</h1>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Closed organizations are retained for 30 days before permanent purge. Upon purge,
                final invoices are issued and remaining paid balances are refunded in full.
              </p>
              <div>
                <Button variant="primary" size="sm" onClick={() => activeStore.navigate("home")}>
                  Return to VibeCloud
                </Button>
              </div>
            </Card>
          ) : (
            <HomeScreen snapshot={snapshot} store={activeStore} />
          )}
        </PublicShell>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider>
      <WorkspaceShell snapshot={snapshot} store={activeStore}>
        {renderWorkspaceContent(snapshot, activeStore)}
      </WorkspaceShell>
    </TooltipProvider>
  );
}
