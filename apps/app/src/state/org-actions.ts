import type {
  AgentVendor,
  AgentWay,
  ApprovalItem,
  ApprovalKind,
  CreateInviteRequest,
  IssueDealKeyRequest,
  NotificationChannel,
  NotificationPrefs,
  TopUpRequest,
  UpdateAutoTopUpRequest,
  UpdateBillingCapRequest,
} from "@repo/contracts";
import type { VibeCloudApiClient } from "../api/client.ts";
import { mayPermission, type VibeCloudSnapshot } from "./types.ts";

export interface StoreAccess {
  getState(): VibeCloudSnapshot;
  setState(patch: Partial<VibeCloudSnapshot>): void;
  refreshAll(): Promise<void>;
}

function errMsg(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function createBillingOrgActions(api: VibeCloudApiClient, store: StoreAccess) {
  const refreshBilling = async (): Promise<void> => {
    if (!mayPermission(store.getState(), "SeeUsage")) return;
    try {
      const billing = await api.getBillingSummary();
      store.setState({ billing });
    } catch {
      return;
    }
  };

  const refreshOrg = async (): Promise<void> => {
    const includeActivity = mayPermission(store.getState(), "ReadRecord");
    try {
      const details = await api.getOrgDetails({ includeActivity });
      store.setState({
        org: details.org,
        members: details.members,
        invites: details.invites,
        activity: includeActivity ? details.activity : [],
      });
    } catch {
      return;
    }
  };

  return {
    refreshBilling,
    topUpWallet: async (input: TopUpRequest): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const billing = await api.topUpWallet(input);
        store.setState({
          billing,
          busy: false,
          toast: input.simulateDecline
            ? "Card declined — balance unchanged"
            : "Added funds to wallet",
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Top-up failed") });
      }
    },
    updateAutoTopUp: async (input: UpdateAutoTopUpRequest): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const billing = await api.updateAutoTopUp(input);
        store.setState({
          billing,
          busy: false,
          toast: input.enabled ? "Auto top-up enabled" : "Auto top-up turned off",
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Failed to update auto top-up") });
      }
    },
    updateBillingCap: async (input: UpdateBillingCapRequest): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const billing = await api.updateBillingCap(input);
        store.setState({ billing, busy: false, toast: "Monthly spend cap updated" });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Failed to update spend cap") });
      }
    },
    refundPaidBalance: async (): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const billing = await api.refundPaidBalance();
        store.setState({
          billing,
          busy: false,
          toast: "Paid balance refunded and auto top-up turned off",
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Refund failed") });
      }
    },
    redeemDealKey: async (code: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const billing = await api.redeemDealKey(code);
        store.setState({ billing, busy: false, toast: `Applied deal key ${code.toUpperCase()}` });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Deal key refused") });
      }
    },
    removeDealKey: async (): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const billing = await api.removeDealKey();
        store.setState({ billing, busy: false, toast: "Deal key removed" });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not remove deal key") });
      }
    },
    refreshOrg,
    inviteMember: async (input: CreateInviteRequest): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.inviteMember(input);
        await refreshOrg();
        store.setState({ busy: false, toast: `Invited ${input.email} as ${input.role}` });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Invite failed") });
      }
    },
    updateMemberRole: async (userId: string, role: CreateInviteRequest["role"]): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.updateMemberRole(userId, role);
        await refreshOrg();
        store.setState({ busy: false, toast: `Updated role to ${role}` });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Role change refused") });
      }
    },
    removeMember: async (userId: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const res = await api.removeMember(userId);
        await refreshOrg();
        store.setState({
          busy: false,
          toast: `Member removed (${res.stoppedContainers} containers stopped, ${res.revokedSessions} sessions revoked)`,
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Cannot remove member") });
      }
    },
  };
}

function createAgentsApprovalsAdminActions(
  api: VibeCloudApiClient,
  store: StoreAccess,
  refreshOrg: () => Promise<void>,
) {
  const refreshAgents = async (): Promise<void> => {
    try {
      const agents = await api.listAgents();
      store.setState({ agents });
    } catch {
      return;
    }
  };

  const refreshApprovals = async (): Promise<void> => {
    try {
      const approvals = await api.listApprovals();
      store.setState({ approvals });
    } catch {
      return;
    }
  };

  const refreshPrefs = async (): Promise<void> => {
    try {
      const data = await api.getPrefs();
      const cur = store.getState();
      store.setState({
        prefs: data.prefs,
        sessions: data.sessions,
        auth: { ...cur.auth, passkeys: data.passkeys },
      });
    } catch {
      return;
    }
  };

  const refreshAdmin = async (): Promise<void> => {
    try {
      const admin = await api.getAdminOverview();
      store.setState({
        adminOrgs: admin.orgs,
        adminDealKeys: admin.dealKeys,
        adminCleanup: admin.cleanup,
      });
    } catch {
      return;
    }
  };

  return {
    refreshAgents,
    connectAgent: async (input: {
      readonly vendor: AgentVendor;
      readonly way: AgentWay;
      readonly label: string;
      readonly deviceName?: string;
      readonly keyCapCents?: number;
    }): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const agents = await api.connectAgent(input);
        store.setState({ agents, busy: false, toast: `Connected ${input.vendor}` });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not connect agent") });
      }
    },
    updateAgent: async (
      agentId: string,
      patch: { readonly failoverOrder?: number; readonly keyCapCents?: number; readonly active?: boolean },
    ): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const agents = await api.updateAgent(agentId, patch);
        store.setState({ agents, busy: false, toast: "Updated agent settings" });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not update agent") });
      }
    },
    disconnectAgent: async (agentId: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const agents = await api.disconnectAgent(agentId);
        store.setState({ agents, busy: false, toast: "Disconnected agent" });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not disconnect agent") });
      }
    },
    refreshApprovals,
    requestApproval: async (input: {
      readonly projectId: string;
      readonly kind: ApprovalKind;
      readonly title: string;
      readonly detail: string;
      readonly cents?: number;
    }): Promise<ApprovalItem | null> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const approval = await api.requestApproval(input);
        await refreshApprovals();
        store.setState({ busy: false, toast: "Approval request queued in Waiting on you" });
        return approval;
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not request approval") });
        return null;
      }
    },
    decideApproval: async (
      approvalId: string,
      decision: "approve" | "reject",
      passkeyVerified: boolean,
    ): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.decideApproval(approvalId, decision, passkeyVerified);
        await Promise.all([refreshApprovals(), refreshOrg()]);
        store.setState({
          busy: false,
          toast: decision === "approve" ? "Approved with passkey" : "Request declined",
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not settle approval") });
      }
    },
    refreshPrefs,
    updatePrefs: async (patch: Partial<NotificationPrefs>): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const prefs = await api.updatePrefs(patch);
        store.setState({ prefs, busy: false, toast: "Saved account preferences" });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not update preferences") });
      }
    },
    pairChannel: async (channel: NotificationChannel, targetAddress: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const prefs = await api.pairChannel(channel, targetAddress);
        store.setState({ prefs, busy: false, toast: `Paired ${channel}` });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not pair notification channel") });
      }
    },
    refreshAdmin,
    suspendOrg: async (orgId: string, reason?: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.suspendOrg(orgId, reason);
        await Promise.all([refreshAdmin(), store.refreshAll()]);
        store.setState({ busy: false, toast: "Organization suspended" });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not suspend organization") });
      }
    },
    reinstateOrg: async (orgId: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.reinstateOrg(orgId);
        await Promise.all([refreshAdmin(), store.refreshAll()]);
        store.setState({ busy: false, toast: "Organization reinstated" });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not reinstate organization") });
      }
    },
    enterSupportView: async (orgId: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.enterSupportView(orgId);
        await Promise.all([refreshOrg(), refreshAdmin()]);
        const cur = store.getState();
        store.setState({
          busy: false,
          auth: { ...cur.auth, supportViewOrgId: orgId as typeof cur.auth.supportViewOrgId },
          toast: "Read-only Support View opened and logged in Team Activity",
        });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not enter support view") });
      }
    },
    issueDealKey: async (input: IssueDealKeyRequest): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.issueDealKey(input);
        await refreshAdmin();
        store.setState({ busy: false, toast: `Issued deal key ${input.code}` });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not issue deal key") });
      }
    },
    revokeDealKey: async (code: string): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        await api.revokeDealKey(code);
        await refreshAdmin();
        store.setState({ busy: false, toast: `Revoked ${code}` });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Could not revoke deal key") });
      }
    },
    reapGlobalCleanup: async (): Promise<void> => {
      store.setState({ busy: true, errorAlert: null });
      try {
        const cleanup = await api.reapGlobalCleanup();
        store.setState({ adminCleanup: cleanup, busy: false, toast: "Global cleanup sweep complete" });
      } catch (err) {
        store.setState({ busy: false, errorAlert: errMsg(err, "Cleanup sweep failed") });
      }
    },
  };
}

export function createOrgAndAdminActions(api: VibeCloudApiClient, store: StoreAccess) {
  const billingOrg = createBillingOrgActions(api, store);
  const agentsAdmin = createAgentsApprovalsAdminActions(api, store, billingOrg.refreshOrg);
  return { ...billingOrg, ...agentsAdmin };
}
