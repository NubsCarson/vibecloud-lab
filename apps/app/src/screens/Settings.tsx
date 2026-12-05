import { useState } from "react";
import type { DeploymentEnv, Project } from "@repo/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  NativeDialog,
  Select,
  StatusDot,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@repo/ui";
import { Download, KeyRound, RefreshCw, Server, Trash2 } from "lucide-react";
import { formatAgo, formatUsd } from "../components/shell/format.ts";
import { activeProjectOf, mayPermission, type ScreenProps } from "../state/store.ts";

interface GeneralTabProps {
  readonly project: Project;
  readonly canBuild: boolean;
  readonly busy: boolean;
  readonly store: ScreenProps["store"];
}

function GeneralSettingsTab({ project, canBuild, busy, store }: GeneralTabProps) {
  const [nameDraft, setNameDraft] = useState(project.name);
  const [maxParallel, setMaxParallel] = useState(project.maxParallel);

  return (
    <Card className="divide-y divide-border overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex flex-col">
          <span className="text-sm font-medium text-foreground">Project name</span>
          <span className="text-xs text-muted-foreground">Slug: {project.slug}</span>
        </div>
        {canBuild ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (nameDraft.trim().length > 0 && nameDraft.trim() !== project.name) {
                void store.updateProject(project.id, { name: nameDraft.trim() });
              }
            }}
          >
            <Input
              aria-label="Project name"
              className="h-8 w-52"
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
            />
            <Button type="submit" size="sm" variant="primary" disabled={busy || nameDraft.trim() === project.name}>
              Save
            </Button>
          </form>
        ) : (
          <span className="text-sm text-muted-foreground">{project.name}</span>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex flex-col">
          <span className="text-sm font-medium text-foreground">Merge when checks pass</span>
          <span className="text-xs text-muted-foreground">
            {project.mirroredRepo
              ? "Off while synced to GitHub — merge via GitHub pull requests."
              : "Automatically merges ready threads after all 10 checks pass."}
          </span>
        </div>
        {canBuild ? (
          <Switch
            aria-label="Merge when checks pass"
            checked={project.autoMerge && !project.mirroredRepo}
            disabled={busy || Boolean(project.mirroredRepo)}
            onCheckedChange={(checked) => {
              void store.updateProject(project.id, { autoMerge: checked });
            }}
          />
        ) : (
          <Badge variant="outline">{project.autoMerge ? "On" : "Off"}</Badge>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex flex-col">
          <span className="text-sm font-medium text-foreground">Parallel threads limit</span>
          <span className="text-xs text-muted-foreground">1 to 16 concurrent threads per project (default 8).</span>
        </div>
        {canBuild ? (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy || maxParallel <= 1}
              onClick={() => {
                const next = Math.max(1, maxParallel - 1);
                setMaxParallel(next);
                void store.updateProject(project.id, { maxParallel: next });
              }}
            >
              -
            </Button>
            <span data-num="" className="w-8 text-center text-sm font-medium text-foreground">
              {maxParallel}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || maxParallel >= 16}
              onClick={() => {
                const next = Math.min(16, maxParallel + 1);
                setMaxParallel(next);
                void store.updateProject(project.id, { maxParallel: next });
              }}
            >
              +
            </Button>
          </div>
        ) : (
          <span data-num="" className="text-sm text-muted-foreground">
            {project.maxParallel}
          </span>
        )}
      </div>
    </Card>
  );
}

interface SecretsTabProps {
  readonly snapshot: ScreenProps["snapshot"];
  readonly store: ScreenProps["store"];
  readonly canManageSecrets: boolean;
}

function SecretsSettingsTab({ snapshot, store, canManageSecrets }: SecretsTabProps) {
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [env, setEnv] = useState<DeploymentEnv>("production");

  const handleSave = () => {
    const normalized = name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_");
    if (!normalized || !value) return;
    const payload = { name: normalized, value, env };
    setName("");
    setValue("");
    store.openPasskeyStepUp({
      title: `Encrypt ${normalized} (${env})`,
      detail: "Secret values are AES-256-GCM encrypted and write-only; they can never be revealed in the UI.",
      actionLabel: "Save encrypted secret",
      onConfirm: async () => {
        await store.upsertProjectSecret(payload);
      },
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <Card className="divide-y divide-border overflow-hidden">
        <CardHeader className="px-5 py-3">
          <CardTitle>Encrypted secrets (write-only)</CardTitle>
          <CardDescription>
            Environment-isolated between Preview and Production. Stored values are never displayed back.
          </CardDescription>
        </CardHeader>
        {snapshot.projectData.secrets.length === 0 ? (
          <CardContent className="p-5 text-sm text-muted-foreground">No encrypted secrets set yet.</CardContent>
        ) : (
          snapshot.projectData.secrets.map((entry) => (
            <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <div className="flex flex-col">
                <span className="font-mono text-sm font-medium text-foreground">{entry.name}</span>
                <span className="text-xs text-muted-foreground">
                  {entry.env} · {entry.maskedHint} · updated {formatAgo(entry.updatedAt)}
                </span>
              </div>
              {canManageSecrets && (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove ${entry.name}`}
                  onClick={() => {
                    store.openPasskeyStepUp({
                      title: `Remove ${entry.name}`,
                      detail: "The next deploy runs without this secret.",
                      actionLabel: "Remove secret",
                      onConfirm: async () => {
                        await store.deleteProjectSecret(entry.name, entry.env);
                      },
                    });
                  }}
                >
                  <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                </Button>
              )}
            </div>
          ))
        )}
      </Card>

      {canManageSecrets && (
        <Card className="p-5">
          <form
            className="grid gap-3 sm:grid-cols-3"
            onSubmit={(event) => {
              event.preventDefault();
              handleSave();
            }}
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor="settings-secret-name">Variable name</Label>
              <Input
                id="settings-secret-name"
                placeholder="STRIPE_SECRET_KEY"
                className="font-mono"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="settings-secret-value">Value (write-only)</Label>
              <Input
                id="settings-secret-value"
                type="password"
                autoComplete="off"
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="settings-secret-env">Environment</Label>
              <Select
                id="settings-secret-env"
                value={env}
                onChange={(event) => setEnv(event.target.value as DeploymentEnv)}
              >
                <option value="production">Production</option>
                <option value="preview">Preview</option>
              </Select>
            </div>
            <div className="flex justify-end sm:col-span-3">
              <Button type="submit" size="sm" variant="primary" disabled={!name.trim() || !value}>
                <KeyRound className="size-3.5" aria-hidden="true" />
                Add / rotate secret
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}

interface MachinesTabProps {
  readonly snapshot: ScreenProps["snapshot"];
  readonly store: ScreenProps["store"];
  readonly projectId: string;
  readonly canBuild: boolean;
  readonly canSeeUsage: boolean;
}

function MachinesSettingsTab({
  snapshot,
  store,
  projectId,
  canBuild,
  canSeeUsage,
}: MachinesTabProps) {
  const { containers, cleanupSavings, totalSavedCents } = snapshot.projectData;
  const awake = containers.filter((c) => c.phase === "Ready" || c.phase === "Busy");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-sm">
          <span className="font-semibold text-foreground">{awake.length} awake</span>
          <span className="text-xs text-muted-foreground">
            Idle containers sleep after 10m and are deleted after 7d asleep.
          </span>
        </div>
        {canBuild && (
          <Button
            size="sm"
            variant="outline"
            disabled={snapshot.busy}
            onClick={() => {
              void store.reapContainers(projectId);
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Reap idle containers
          </Button>
        )}
      </div>

      <Card className="divide-y divide-border overflow-hidden">
        {containers.length === 0 ? (
          <CardContent className="p-5 text-sm text-muted-foreground">No containers provisioned yet.</CardContent>
        ) : (
          containers.map((box) => (
            <div key={box.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="flex items-center gap-2.5">
                <StatusDot
                  tone={box.phase === "Busy" ? "run" : box.phase === "Ready" ? "ok" : "off"}
                  label={box.phase}
                />
                <div className="flex flex-col">
                  <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <span className="font-mono">{box.id}</span>
                    {box.isSpare && <Badge variant="secondary">Warm spare</Badge>}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {box.ownerEmail} · {box.size} · {box.phase}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span data-num="">
                  Idle {Math.floor(box.idleSecs / 60)}m / 10m TTL
                </span>
                <span data-num="">Billed {box.billedSecs}s</span>
              </div>
            </div>
          ))
        )}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            <Server className="size-4 text-ok" aria-hidden="true" />
            <CardTitle>Cleaned up</CardTitle>
          </div>
          {canSeeUsage && (
            <Badge variant="ok" data-num="">
              Saved {formatUsd(totalSavedCents)} this month
            </Badge>
          )}
        </CardHeader>
        <div className="divide-y divide-border">
          {cleanupSavings.length === 0 ? (
            <div className="p-5 text-xs text-muted-foreground">No idle container cleanups recorded yet.</div>
          ) : (
            cleanupSavings.map((ev) => (
              <div key={ev.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-xs">
                <div className="flex flex-col">
                  <span className="font-medium text-foreground">{ev.reason}</span>
                  <span className="font-mono text-muted-foreground">
                    {ev.containerId} · {formatAgo(ev.cleanedAt)}
                  </span>
                </div>
                {canSeeUsage && (
                  <span data-num="" className="font-semibold text-ok">
                    +{formatUsd(ev.savedCents)} saved
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}

interface CodeTabProps {
  readonly project: Project;
  readonly snapshot: ScreenProps["snapshot"];
  readonly store: ScreenProps["store"];
  readonly canBuild: boolean;
}

function CodeSettingsTab({ project, snapshot, store, canBuild }: CodeTabProps) {
  const [mirrorRepo, setMirrorRepo] = useState(project.mirroredRepo ?? "");
  const bundle = snapshot.projectData.lastExport;

  return (
    <div className="flex flex-col gap-4">
      <Card className="divide-y divide-border overflow-hidden">
        <div className="flex flex-col gap-1.5 px-5 py-4">
          <span className="text-sm font-medium text-foreground">Git repository clone URL</span>
          <code className="rounded-md border border-border bg-muted px-3 py-2 font-mono text-xs text-foreground">
            git clone https://git.vibecloud.dev/{snapshot.org?.slug ?? "org"}/{project.slug}.git
          </code>
          <span className="text-xs text-muted-foreground">
            Authenticate via <code className="font-mono">pnpm cli git-credential get</code>. Works for every seated
            member.
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex flex-col">
            <span className="text-sm font-medium text-foreground">Sync to GitHub</span>
            <span className="text-xs text-muted-foreground">
              {project.mirroredRepo
                ? `Mirroring to ${project.mirroredRepo}`
                : "Mirror branches to an empty GitHub repository."}
            </span>
          </div>
          {canBuild && (
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = mirrorRepo.trim();
                void store.updateProject(project.id, {
                  mirroredRepo: trimmed.length > 0 ? trimmed : null,
                });
              }}
            >
              <Input
                aria-label="GitHub repository"
                placeholder="org/repo"
                className="h-8 w-44 font-mono text-xs"
                value={mirrorRepo}
                onChange={(event) => setMirrorRepo(event.target.value)}
              />
              <Button type="submit" size="sm" variant="outline" disabled={snapshot.busy}>
                {project.mirroredRepo ? "Update sync" : "Enable sync"}
              </Button>
            </form>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex flex-col">
            <span className="text-sm font-medium text-foreground">1-click Cloudflare Export</span>
            <span className="text-xs text-muted-foreground">
              Packs git repo, production SQL dump, .env.example (names only), self-contained alchemy.run.ts, and README.
            </span>
          </div>
          {canBuild && (
            <Button
              size="sm"
              variant="primary"
              disabled={snapshot.busy}
              onClick={() => {
                void store.exportProjectBundle(project.id);
              }}
            >
              <Download className="size-3.5" aria-hidden="true" />
              Export bundle
            </Button>
          )}
        </div>
      </Card>

      {bundle && (
        <Card className="p-5">
          <CardHeader className="pb-2">
            <CardTitle>Export ready · {bundle.projectSlug}-export.tar.gz</CardTitle>
            <CardDescription>
              Zero secret values included (.env.example only). Run <code className="font-mono">pnpm cli deploy</code>{" "}
              against your own Cloudflare account.
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-1.5">
            {bundle.files.map((file) => (
              <div
                key={file.path}
                className="flex items-center justify-between rounded border border-border bg-muted/40 px-3 py-1.5 font-mono text-xs"
              >
                <span>{file.path}</span>
                <span className="text-muted-foreground">{file.content.length} bytes</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

const SETTINGS_TABS = ["general", "secrets", "machines", "code", "delete"] as const;

export function SettingsScreen({ snapshot, store }: ScreenProps) {
  const [fallbackTab, setFallbackTab] = useState("general");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const project = activeProjectOf(snapshot);
  const suspended = Boolean(snapshot.org?.suspended);
  const canBuild = mayPermission(snapshot, "Build") && !suspended;
  const canManageSecrets = mayPermission(snapshot, "ManageSecrets") && !suspended;
  const canDelete = mayPermission(snapshot, "DeleteProject") && !suspended;
  const canSeeUsage = mayPermission(snapshot, "SeeUsage");

  if (!project) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-6">
        <Alert variant="info">Select a project to view its settings.</Alert>
      </div>
    );
  }

  const routeSub = snapshot.route.sub;
  const tab =
    routeSub && SETTINGS_TABS.includes(routeSub as (typeof SETTINGS_TABS)[number])
      ? routeSub
      : fallbackTab;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {project.name} · Settings
          </h2>
          <p className="text-xs text-muted-foreground">
            General configuration, write-only encrypted secrets, container machines, code export, and lifecycle.
          </p>
        </div>
      </div>

      <Tabs
        value={tab}
        onValueChange={(next) => {
          setFallbackTab(next);
          store.navigate("settings", { projectId: project.id, sub: next });
        }}
        className="flex flex-col gap-4"
      >
        <TabsList className="w-fit flex-wrap">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="secrets">Secrets</TabsTrigger>
          <TabsTrigger value="machines">Machines</TabsTrigger>
          <TabsTrigger value="code">Code &amp; Export</TabsTrigger>
          {canDelete && <TabsTrigger value="delete">Delete</TabsTrigger>}
        </TabsList>

        <TabsContent value="general">
          <GeneralSettingsTab project={project} canBuild={canBuild} busy={snapshot.busy} store={store} />
        </TabsContent>

        <TabsContent value="secrets">
          <SecretsSettingsTab snapshot={snapshot} store={store} canManageSecrets={canManageSecrets} />
        </TabsContent>

        <TabsContent value="machines">
          <MachinesSettingsTab
            snapshot={snapshot}
            store={store}
            projectId={project.id}
            canBuild={canBuild}
            canSeeUsage={canSeeUsage}
          />
        </TabsContent>

        <TabsContent value="code">
          <CodeSettingsTab project={project} snapshot={snapshot} store={store} canBuild={canBuild} />
        </TabsContent>

        {canDelete && (
          <TabsContent value="delete">
            <Card className="p-5">
              <div className="flex flex-col gap-3">
                <h3 className="text-sm font-semibold text-destructive">Delete {project.name}</h3>
                <p className="text-xs text-muted-foreground">
                  Stops running machines and takes deployments offline immediately. Code, database snapshots, and
                  configuration are retained for 30 days so you can restore the project before permanent purge.
                </p>
                <div>
                  <Button variant="danger" size="sm" onClick={() => setDeleteDialogOpen(true)}>
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Delete project (30-day retention)
                  </Button>
                </div>
              </div>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      <NativeDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={`Delete ${project.name}`}
        description="Retained for 30 days in Projects → Deleted before permanent purge."
      >
        <div className="flex flex-col gap-4 text-sm">
          <p className="text-muted-foreground">
            All active containers stop immediately. You can restore {project.name} within 30 days.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setDeleteDialogOpen(false);
                store.openPasskeyStepUp({
                  title: `Delete ${project.name}`,
                  detail: "Deletions require a passkey confirmation.",
                  actionLabel: "Delete project",
                  onConfirm: async () => {
                    await store.deleteProject(project.id);
                    store.navigate("projects");
                  },
                });
              }}
            >
              Continue with passkey
            </Button>
          </div>
        </div>
      </NativeDialog>
    </div>
  );
}
