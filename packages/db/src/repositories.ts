import { createBillingRepositories } from "./repos-billing.ts";
import { createIdentityRepositories } from "./repos-identity.ts";
import { createInfraRepositories } from "./repos-infra.ts";
import { createManagedBackendRepositories } from "./repos-managed-backend.ts";
import { createWorkspaceRepositories } from "./repos-workspace.ts";
import type { DbStore } from "./store.ts";

export function createVibeCloudRepositories(db: DbStore) {
  return {
    ...createIdentityRepositories(db),
    ...createBillingRepositories(db),
    ...createInfraRepositories(db),
    ...createWorkspaceRepositories(db),
    ...createManagedBackendRepositories(db),
  };
}

export type VibeCloudRepositories = ReturnType<typeof createVibeCloudRepositories>;
