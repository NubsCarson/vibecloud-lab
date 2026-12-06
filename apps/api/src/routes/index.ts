import type { OrgFieldCipher, VibeCloudRepositories } from "@repo/db";
import type {
  ContainerExecutor,
  EmailDeliveryAdapter,
  OAuthEnvMap,
  OAuthStateStore,
  TenantDeployExecutor,
  WebAuthnChallengeStore,
} from "../adapters/index.ts";
import { createAuthRoutes, seedTidewaterSandbox } from "../auth/index.ts";
import {
  checkFetchMetadata,
  createRealtimeHub,
  resolveSessionContext,
  type RealtimeHub,
} from "../middleware/index.ts";
import { createBillingRoutes } from "./billing.ts";
import { createMemoryCacheBlobStore, type CacheBlobStore } from "./cache.ts";
import { createIdentityRoutes } from "./identity.ts";
import { createManagedBackendRoutes } from "./managed-backend.ts";
import type { ManagedBackendAiEnv } from "./managed-backend-ai.ts";
import { createProjectsRoutes } from "./projects.ts";
import { createWorkspaceRoutes } from "./workspace.ts";

export { buildBillingSummary, createBillingRoutes, type BillingRouteDeps } from "./billing.ts";
export { buildProjectExportBundle, type ProjectExportInput } from "./export-bundle.ts";
export {
  buildStaffOrgRow,
  createIdentityRoutes,
  mapCleanupDto,
  mapDealKeyDto,
  type IdentityRouteDeps,
  type RouteHandler,
} from "./identity.ts";
export {
  createManagedBackendRoutes,
  type ManagedBackendRouteDeps,
} from "./managed-backend.ts";
export type { ManagedBackendAiEnv } from "./managed-backend-ai.ts";
export { createProjectsRoutes, mapProjectDto, type ProjectsRouteDeps } from "./projects.ts";
export { createWorkspaceRoutes, type WorkspaceRouteDeps } from "./workspace.ts";

export interface ControlPlaneRouterDeps {
  readonly repos: VibeCloudRepositories;
  readonly cipher: OrgFieldCipher;
  readonly blobStore?: CacheBlobStore;
  readonly hub?: RealtimeHub;
  readonly stripeKey?: string | null;
  readonly stripeWebhookKey?: string | null;
  readonly appBaseUrl?: string;
  readonly oauthEnv?: OAuthEnvMap;
  readonly aiEnv?: ManagedBackendAiEnv;
  readonly emailAdapter?: EmailDeliveryAdapter;
  readonly challengeStore?: WebAuthnChallengeStore;
  readonly oauthStateStore?: OAuthStateStore;
  readonly containerExecutor?: ContainerExecutor;
  readonly tenantDeployExecutor?: TenantDeployExecutor;
  readonly fetchImpl?: typeof fetch;
}

export interface ControlPlaneRouter {
  readonly hub: RealtimeHub;
  seedTidewater(): ReturnType<typeof seedTidewaterSandbox>;
  handle(request: Request): Promise<Response | null>;
}

export function createControlPlaneRouter(deps: ControlPlaneRouterDeps): ControlPlaneRouter {
  const hub = deps.hub ?? createRealtimeHub();
  const authRoutes = createAuthRoutes({
    repos: deps.repos,
    cipher: deps.cipher,
    hub,
    appBaseUrl: deps.appBaseUrl,
    oauthEnv: deps.oauthEnv,
    emailAdapter: deps.emailAdapter,
    challengeStore: deps.challengeStore,
    oauthStateStore: deps.oauthStateStore,
    fetchImpl: deps.fetchImpl,
  });
  const identityRoutes = createIdentityRoutes({ repos: deps.repos, hub });
  const billingRoutes = createBillingRoutes({
    repos: deps.repos,
    hub,
    stripeKey: deps.stripeKey,
    stripeWebhookKey: deps.stripeWebhookKey,
    appBaseUrl: deps.appBaseUrl,
  });
  const managedBackendRoutes = createManagedBackendRoutes({
    repos: deps.repos,
    cipher: deps.cipher,
    blobStore: deps.blobStore ?? createMemoryCacheBlobStore(),
    hub,
    appBaseUrl: deps.appBaseUrl,
    stripeKey: deps.stripeKey,
    aiEnv: deps.aiEnv,
    fetchImpl: deps.fetchImpl,
  });
  const projectsRoutes = createProjectsRoutes({
    repos: deps.repos,
    cipher: deps.cipher,
    hub,
    containerExecutor: deps.containerExecutor,
    tenantDeployExecutor: deps.tenantDeployExecutor,
  });
  const workspaceRoutes = createWorkspaceRoutes({
    repos: deps.repos,
    hub,
    appBaseUrl: deps.appBaseUrl,
  });

  const handlers = [
    authRoutes,
    identityRoutes,
    billingRoutes,
    managedBackendRoutes,
    projectsRoutes,
    workspaceRoutes,
  ];

  return {
    hub,
    seedTidewater: () => seedTidewaterSandbox(deps.repos, deps.cipher),
    async handle(request: Request): Promise<Response | null> {
      const csrfRejection = checkFetchMetadata(request);
      if (csrfRejection) {
        return csrfRejection;
      }
      const pathname = new URL(request.url).pathname;
      const session = pathname.startsWith("/v1/apps/")
        ? null
        : resolveSessionContext(request, deps.repos);
      for (const handler of handlers) {
        const response = await handler.handle(request, session);
        if (response) {
          return response;
        }
      }
      return null;
    },
  };
}
