import { useState } from "react";
import { Fingerprint, ShieldCheck } from "lucide-react";
import { Alert, Button, Input, Label, NativeDialog } from "@repo/ui";
import type { VibeCloudSnapshot, VibeCloudStore } from "../../state/store.ts";

export interface PasskeyStepUpModalProps {
  readonly snapshot: VibeCloudSnapshot;
  readonly store: VibeCloudStore;
}

export function PasskeyStepUpModal({ snapshot, store }: PasskeyStepUpModalProps) {
  const modal = snapshot.passkeyModal;
  const hasPasskey = snapshot.auth.passkeys.length > 0;
  const [newLabel, setNewLabel] = useState("MacBook Touch ID");

  if (!modal) return null;

  return (
    <NativeDialog
      open={true}
      onOpenChange={(open) => {
        if (!open) store.closePasskeyStepUp();
      }}
      title={modal.title}
      description={modal.detail}
      size="sm"
    >
      <div className="flex flex-col gap-4">
        {hasPasskey ? (
          <>
            <Alert variant="info">
              <div className="flex items-start gap-2.5 text-xs">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium text-foreground">Passkey verification required</span>
                  <span className="text-muted-foreground">
                    Signed in with {snapshot.auth.passkeys[0]?.label ?? "device passkey"}. This
                    approval is single-use and recorded in Team Activity.
                  </span>
                </div>
              </div>
            </Alert>
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => store.closePasskeyStepUp()}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={snapshot.busy}
                onClick={() => void store.confirmPasskeyStepUp()}
              >
                <Fingerprint className="size-3.5" aria-hidden="true" />
                <span>{modal.actionLabel || "Approve with passkey"}</span>
              </Button>
            </div>
          </>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const label = newLabel.trim() || "Device passkey";
              void store.registerPasskey(label);
            }}
          >
            <Alert variant="warn">
              <p className="text-xs leading-relaxed">
                Add a passkey to approve this. Production deploys, database restores, and store
                submissions always require passkey confirmation.
              </p>
            </Alert>
            <div className="flex flex-col gap-1">
              <Label htmlFor="passkey-stepup-label">Passkey label</Label>
              <Input
                id="passkey-stepup-label"
                value={newLabel}
                onChange={(event) => setNewLabel(event.target.value)}
                placeholder="MacBook Touch ID"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => store.closePasskeyStepUp()}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={snapshot.busy}>
                <Fingerprint className="size-3.5" aria-hidden="true" />
                <span>Add a passkey to approve this</span>
              </Button>
            </div>
          </form>
        )}
      </div>
    </NativeDialog>
  );
}
