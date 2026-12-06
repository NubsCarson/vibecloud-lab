import { useState } from "react";
import type { ActivityCategory, ActivityEntry, CreateInviteRequest, Member } from "@repo/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  NativeDialog,
  Select,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@repo/ui";
import { Eye, Plus, Trash2, Users } from "lucide-react";
import { formatAgo, initialsOf } from "../components/shell/format.ts";
import { mayPermission, type ScreenProps } from "../state/store.ts";

const ASSIGNABLE_ROLES: readonly CreateInviteRequest["role"][] = [
  "Owner",
  "Admin",
  "Developer",
  "Billing",
];

const ACTIVITY_FILTER_VALUES: readonly ("all" | ActivityCategory)[] = [
  "all",
  "staff",
  "team",
  "billing",
  "deploy",
  "security",
  "project",
  "auth",
];

function isStaffEntry(entry: ActivityEntry): boolean {
  return entry.actorRole === "Staff" || entry.category === "staff" || entry.channel === "staff";
}

function inviteDaysLeft(expiresAt: number): number {
  const diffMs = expiresAt - Date.now();
  return Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
}

interface MembersTabProps {
  readonly snapshot: ScreenProps["snapshot"];
  readonly store: ScreenProps["store"];
  readonly canManageMembers: boolean;
  readonly isOwner: boolean;
  readonly onOpenInvite: () => void;
  readonly onRequestRemove: (member: Member) => void;
}

function MembersTabContent({
  snapshot,
  store,
  canManageMembers,
  isOwner,
  onOpenInvite,
  onRequestRemove,
}: MembersTabProps) {
  const ownerCount = snapshot.members.filter((m) => m.role === "Owner").length;
  const assignableForCaller = isOwner
    ? ASSIGNABLE_ROLES
    : ASSIGNABLE_ROLES.filter((r) => r !== "Owner");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Users className="size-4" aria-hidden="true" />
          <span>
            {snapshot.members.length} member{snapshot.members.length === 1 ? "" : "s"} ·{" "}
            {snapshot.invites.filter((i) => i.status === "pending").length} pending invite
            {snapshot.invites.filter((i) => i.status === "pending").length === 1 ? "" : "s"}
          </span>
        </div>
        {canManageMembers && (
          <Button size="sm" variant="primary" onClick={onOpenInvite}>
            <Plus className="size-3.5" aria-hidden="true" />
            Invite member
          </Button>
        )}
      </div>

      <Card className="divide-y divide-border overflow-hidden">
        {snapshot.members.map((member) => {
          const isLastOwner = member.role === "Owner" && ownerCount <= 1;
          const outranksCaller = member.role === "Owner" && !isOwner;
          const canEditThis = canManageMembers && !outranksCaller;

          return (
            <div
              key={member.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-semibold text-foreground">
                  {initialsOf(member.name)}
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium text-foreground">{member.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {member.email} · {member.passkeyCount} passkey{member.passkeyCount === 1 ? "" : "s"}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {canEditThis && !isLastOwner ? (
                  <Select
                    aria-label={`Role for ${member.name}`}
                    value={member.role}
                    disabled={snapshot.busy}
                    className="h-8 w-32 text-xs"
                    onChange={(event) => {
                      void store.updateMemberRole(
                        member.userId,
                        event.target.value as CreateInviteRequest["role"],
                      );
                    }}
                  >
                    {assignableForCaller.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Badge variant="outline">{member.role}</Badge>
                )}

                {canEditThis && !isLastOwner && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove ${member.name}`}
                    disabled={snapshot.busy}
                    onClick={() => onRequestRemove(member)}
                  >
                    <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}

        {snapshot.invites
          .filter((inv) => inv.status === "pending")
          .map((invite) => (
            <div
              key={invite.id}
              className="flex flex-wrap items-center justify-between gap-3 bg-muted/25 px-5 py-3.5"
            >
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium text-foreground">{invite.email}</span>
                <span className="text-xs text-muted-foreground">
                  Invited · expires in {inviteDaysLeft(invite.expiresAt)}d (unbilled until accepted)
                </span>
              </div>
              <Badge variant="warn">{invite.role} · Pending</Badge>
            </div>
          ))}
      </Card>
    </div>
  );
}

interface ActivityTabProps {
  readonly entries: readonly ActivityEntry[];
  readonly filter: "all" | ActivityCategory;
  readonly onFilterChange: (next: "all" | ActivityCategory) => void;
}

function ActivityTabContent({ entries, filter, onFilterChange }: ActivityTabProps) {
  const filtered = entries.filter((entry) => {
    if (filter === "all") return true;
    if (filter === "staff") return isStaffEntry(entry);
    return entry.category === filter;
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          12-month append-only audit log. Every Staff Support View opening is logged transparently.
        </span>
        <Select
          aria-label="Filter activity category"
          className="h-8 w-44 text-xs"
          value={filter}
          onChange={(event) => onFilterChange(event.target.value as "all" | ActivityCategory)}
        >
          {ACTIVITY_FILTER_VALUES.map((val) => (
            <option key={val} value={val}>
              {val === "all" ? "All activity" : val === "staff" ? "Staff Support View" : val}
            </option>
          ))}
        </Select>
      </div>

      <Card className="divide-y divide-border overflow-hidden">
        {filtered.length === 0 ? (
          <CardContent className="p-6 text-sm text-muted-foreground">No recorded activity yet.</CardContent>
        ) : (
          filtered.map((entry) => {
            const staff = isStaffEntry(entry);
            return (
              <div
                key={entry.id}
                data-activity-staff={staff ? "true" : undefined}
                className={
                  staff
                    ? "flex flex-wrap items-start justify-between gap-2 bg-warn/10 px-5 py-3.5"
                    : "flex flex-wrap items-start justify-between gap-2 px-5 py-3.5"
                }
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {staff && (
                      <Badge variant="warn">
                        <Eye className="size-3" aria-hidden="true" />
                        Staff
                      </Badge>
                    )}
                    <span className="text-sm font-medium text-foreground">{entry.summary}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {entry.actorName} ({entry.actorRole}) · {entry.channel}
                  </span>
                </div>
                <span data-num="" className="shrink-0 text-xs text-muted-foreground">
                  {formatAgo(entry.createdAt)}
                </span>
              </div>
            );
          })
        )}
      </Card>
    </div>
  );
}

export function TeamScreen({ snapshot, store }: ScreenProps) {
  const [fallbackTab, setFallbackTab] = useState<"members" | "activity">("members");
  const [activityFilter, setActivityFilter] = useState<"all" | ActivityCategory>("all");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<CreateInviteRequest["role"]>("Developer");
  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);

  const tab: "members" | "activity" =
    snapshot.route.sub === "activity" || snapshot.route.sub === "members"
      ? snapshot.route.sub
      : fallbackTab;

  const suspended = Boolean(snapshot.org?.suspended);
  const isOwner = snapshot.auth.role === "Owner";
  const canManageMembers = mayPermission(snapshot, "ManageMembers") && !suspended;
  const canReadRecord = mayPermission(snapshot, "ReadRecord");
  const assignableRoles = isOwner
    ? ASSIGNABLE_ROLES
    : ASSIGNABLE_ROLES.filter((r) => r !== "Owner");

  const handleSendInvite = () => {
    const email = inviteEmail.trim().toLowerCase();
    if (!email.includes("@")) return;
    setInviteOpen(false);
    setInviteEmail("");
    void store.inviteMember({ email, role: inviteRole });
  };

  const handleConfirmRemove = () => {
    if (!removeTarget) return;
    const targetUserId = removeTarget.userId;
    setRemoveTarget(null);
    void store.removeMember(targetUserId);
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {snapshot.org?.name ?? "Team"}
          </h2>
          <p className="text-xs text-muted-foreground">
            Builder seats (Owner, Admin, Developer) are $15/mo with $5 shared usage. Billing and Reviewer seats are $0.
          </p>
        </div>
        {snapshot.org && (
          <Badge variant={suspended ? "destructive" : "outline"}>
            {suspended ? "Suspended" : snapshot.org.planName}
          </Badge>
        )}
      </div>

      {canReadRecord ? (
        <Tabs
          value={tab}
          onValueChange={(next) => {
            const target = next === "activity" ? "activity" : "members";
            setFallbackTab(target);
            store.navigate("team", { sub: target });
          }}
          className="flex flex-col gap-4"
        >
          <TabsList className="w-fit">
            <TabsTrigger value="members">Members</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
          <TabsContent value="members">
            <MembersTabContent
              snapshot={snapshot}
              store={store}
              canManageMembers={canManageMembers}
              isOwner={isOwner}
              onOpenInvite={() => setInviteOpen(true)}
              onRequestRemove={setRemoveTarget}
            />
          </TabsContent>
          <TabsContent value="activity">
            <ActivityTabContent
              entries={snapshot.activity}
              filter={activityFilter}
              onFilterChange={setActivityFilter}
            />
          </TabsContent>
        </Tabs>
      ) : (
        <MembersTabContent
          snapshot={snapshot}
          store={store}
          canManageMembers={canManageMembers}
          isOwner={isOwner}
          onOpenInvite={() => setInviteOpen(true)}
          onRequestRemove={setRemoveTarget}
        />
      )}

      <NativeDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        title="Invite to organization"
        description="Invites expire after 7 days and are not billed until accepted."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleSendInvite();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="team-invite-email-input">Email address</Label>
            <Input
              id="team-invite-email-input"
              type="email"
              placeholder="alex@company.com"
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="team-invite-role-select">Role</Label>
            <Select
              id="team-invite-role-select"
              value={inviteRole}
              onChange={(event) => setInviteRole(event.target.value as CreateInviteRequest["role"])}
            >
              {assignableRoles.map((r) => (
                <option key={r} value={r}>
                  {r} {r === "Billing" ? "($0/mo)" : "($15/mo builder seat)"}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!inviteEmail.includes("@") || snapshot.busy}>
              Send 7-day invite
            </Button>
          </div>
        </form>
      </NativeDialog>

      <NativeDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
        title={removeTarget ? `Remove ${removeTarget.name}` : "Remove member"}
        description="Immediately stops their containers, revokes git credentials & sessions, and wipes their cloud-box logins."
      >
        <div className="flex flex-col gap-4 text-sm">
          <Alert variant="warn" className="text-xs">
            Removing {removeTarget?.name ?? "this member"} ends their running containers and revokes their git
            credentials at once. Existing project threads stay available for remaining builders to continue.
          </Alert>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemoveTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmRemove}>
              Remove member
            </Button>
          </div>
        </div>
      </NativeDialog>
    </div>
  );
}
