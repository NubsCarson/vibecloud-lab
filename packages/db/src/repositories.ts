import { createBillingRepositories } from "./repos-billing.ts";
import { createIdentityRepositories } from "./repos-identity.ts";
import { createInfraRepositories } from "./repos-infra.ts";
import { createWorkspaceRepositories } from "./repos-workspace.ts";
import type { DbStore } from "./store.ts";

export function createVibeCloudRepositories(db: DbStore) {
  return {
    ...createIdentityRepositories(db),
    ...createBillingRepositories(db),
    ...createInfraRepositories(db),
    ...createWorkspaceRepositories(db),
  };
}

export type VibeCloudRepositories = ReturnType<typeof createVibeCloudRepositories>;
