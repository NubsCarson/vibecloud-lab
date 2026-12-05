import { useState } from "react";
import { Check, Link2, Send } from "lucide-react";
import type { ClientReviewBundle } from "@repo/contracts";
import { Alert, Badge, Button, Card, Input, Label, Textarea } from "@repo/ui";
import type { ScreenProps } from "../state/store.ts";

function ReviewPrototypeCanvas({
  clientReview,
  mode,
  draftPin,
  onModeChange,
  onDropPin,
}: {
  readonly clientReview: ClientReviewBundle;
  readonly mode: "comment" | "try";
  readonly draftPin: { readonly x: number; readonly y: number } | null;
  readonly onModeChange: (next: "comment" | "try") => void;
  readonly onDropPin: (coords: { readonly x: number; readonly y: number }) => void;
}) {
  return (
    <div className="flex flex-col gap-3 lg:col-span-2">
      <div role="group" aria-label="Review mode" className="inline-flex w-fit rounded-md bg-muted p-0.5">
        <button
          type="button"
          aria-pressed={mode === "comment"}
          onClick={() => onModeChange("comment")}
          className={
            mode === "comment"
              ? "cursor-pointer rounded-sm bg-card px-3 py-1 text-xs font-medium text-foreground shadow-sm"
              : "cursor-pointer rounded-sm px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
          }
        >
          Comment
        </button>
        <button
          type="button"
          aria-pressed={mode === "try"}
          onClick={() => onModeChange("try")}
          className={
            mode === "try"
              ? "cursor-pointer rounded-sm bg-card px-3 py-1 text-xs font-medium text-foreground shadow-sm"
              : "cursor-pointer rounded-sm px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
          }
        >
          Try it
        </button>
      </div>

      <Card className="relative min-h-80 overflow-hidden bg-muted/40 p-5">
        <div className="flex items-center justify-between border-b border-border pb-3 text-xs">
          <span className="font-semibold text-foreground">{clientReview.projectName}</span>
          <span className="text-muted-foreground">{clientReview.currentVersion.summary}</span>
        </div>
        <div className="grid flex-1 grid-cols-1 gap-3 py-5 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-semibold text-foreground">Interactive Prototype</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {mode === "comment"
                ? "Click anywhere on this prototype canvas to pin a numbered comment."
                : "Interactive try-it mode active — inspect layout without dropping pins."}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-semibold text-foreground">Version Notes</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Zero login required. Your comments go directly to the project Design tab.
            </p>
          </div>
        </div>

        {mode === "comment" && (
          <button
            type="button"
            aria-label="Pin a comment on the prototype"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const x =
                rect.width > 0
                  ? Math.round(((event.clientX - rect.left) / rect.width) * 100)
                  : 50;
              const y =
                rect.height > 0
                  ? Math.round(((event.clientY - rect.top) / rect.height) * 100)
                  : 50;
              onDropPin({ x: Math.min(95, Math.max(5, x)), y: Math.min(92, Math.max(12, y)) });
            }}
            className="absolute inset-0 cursor-crosshair border-none bg-transparent"
          />
        )}

        {clientReview.pins.map((pin) => (
          <span
            key={pin.id}
            data-pin=""
            data-pin-done={pin.state === "resolved" || pin.state === "no_change" ? "true" : "false"}
            style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
            className="pointer-events-none"
          >
            {pin.num}
          </span>
        ))}

        {draftPin && (
          <span
            data-pin=""
            style={{ left: `${draftPin.x}%`, top: `${draftPin.y}%` }}
            className="pointer-events-none ring-2 ring-foreground"
          >
            {clientReview.pins.length + 1}
          </span>
        )}
      </Card>
    </div>
  );
}

export function ReviewScreen({ snapshot, store }: ScreenProps) {
  const { clientReview, route, busy, toast, errorAlert } = snapshot;
  const token = route.token ?? "astoria-7fk2";
  const [mode, setMode] = useState<"comment" | "try">("comment");
  const [reviewerName, setReviewerName] = useState("");
  const [reviewerEmail, setReviewerEmail] = useState("");
  const [draftPin, setDraftPin] = useState<{ readonly x: number; readonly y: number } | null>(null);
  const [draftBody, setDraftBody] = useState("");
  const [verdictAsk, setVerdictAsk] = useState<"approve" | "changes" | null>(null);

  if (!clientReview) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-3 px-4 text-center">
        <Link2 className="size-7 text-muted-foreground" aria-hidden="true" />
        <h1 className="text-xl font-semibold text-foreground">
          {busy ? "Loading client review..." : "This link has ended"}
        </h1>
        <p className="text-xs text-muted-foreground">
          {errorAlert ?? "Ask the project team for an active review link."}
        </p>
      </main>
    );
  }

  const versionNum = clientReview.currentVersion.versionNum;
  const submitVerdict = (verdict: "approve" | "changes") => {
    const name = reviewerName.trim();
    if (!name) {
      setVerdictAsk(verdict);
      return;
    }
    setVerdictAsk(null);
    void store.postClientVerdict(token, { reviewerName: name, verdict });
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <h1 className="text-lg font-semibold tracking-tight text-foreground">
            {clientReview.projectName}
          </h1>
          <Badge variant="secondary" className="font-mono">
            v{versionNum}
          </Badge>
          {clientReview.approved && <Badge variant="ok">Approved</Badge>}
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Your verdict on version ${versionNum}`}>
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            onClick={() => submitVerdict("approve")}
          >
            <Check className="size-3.5" aria-hidden="true" />
            <span>Approve v{versionNum}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            loading={busy}
            onClick={() => submitVerdict("changes")}
          >
            Ask for changes
          </Button>
        </div>
      </header>

      {verdictAsk && (
        <Card className="gap-3 border-brand p-4">
          <form
            className="flex flex-wrap items-end gap-2.5"
            onSubmit={(event) => {
              event.preventDefault();
              submitVerdict(verdictAsk);
            }}
          >
            <div className="flex flex-1 flex-col gap-1">
              <Label htmlFor="review-verdict-name">Your name (no account required)</Label>
              <Input
                id="review-verdict-name"
                value={reviewerName}
                onChange={(event) => setReviewerName(event.target.value)}
                placeholder="e.g. Hannah Brooks"
              />
            </div>
            <Button type="submit" variant="primary" size="md" disabled={!reviewerName.trim()}>
              {verdictAsk === "approve" ? `Approve v${versionNum}` : "Ask for changes"}
            </Button>
            <Button variant="ghost" size="md" onClick={() => setVerdictAsk(null)}>
              Cancel
            </Button>
          </form>
        </Card>
      )}

      {clientReview.newSinceLastVisit.length > 0 && (
        <Alert variant="info" className="py-2 text-xs">
          <strong>New since your last visit:</strong>{" "}
          {clientReview.newSinceLastVisit.join(" · ")}
        </Alert>
      )}

      {(toast || errorAlert) && (
        <Alert variant={errorAlert ? "destructive" : "ok"} className="py-2 text-xs">
          {errorAlert ?? toast}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <ReviewPrototypeCanvas
          clientReview={clientReview}
          mode={mode}
          draftPin={draftPin}
          onModeChange={(next) => {
            setMode(next);
            if (next === "try") setDraftPin(null);
          }}
          onDropPin={setDraftPin}
        />

        <div className="flex flex-col gap-3">
          {draftPin && (
            <Card className="gap-3 border-brand p-4">
              <form
                className="flex flex-col gap-2.5"
                onSubmit={(event) => {
                  event.preventDefault();
                  const name = reviewerName.trim();
                  const body = draftBody.trim();
                  if (!name || !body) return;
                  void store
                    .postClientPin(token, {
                      reviewerName: name,
                      ...(reviewerEmail.trim() ? { reviewerEmail: reviewerEmail.trim() } : {}),
                      panel: "canvas",
                      x: draftPin.x,
                      y: draftPin.y,
                      body,
                    })
                    .then(() => {
                      setDraftPin(null);
                      setDraftBody("");
                    });
                }}
              >
                <div className="flex flex-col gap-1">
                  <Label htmlFor="pin-author-name">Your name</Label>
                  <Input
                    id="pin-author-name"
                    value={reviewerName}
                    onChange={(event) => setReviewerName(event.target.value)}
                    placeholder="Hannah Brooks"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="pin-author-email">Email for new versions (optional)</Label>
                  <Input
                    id="pin-author-email"
                    type="email"
                    value={reviewerEmail}
                    onChange={(event) => setReviewerEmail(event.target.value)}
                    placeholder="hannah@client.example"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="pin-comment-body">What should change here?</Label>
                  <Textarea
                    id="pin-comment-body"
                    rows={3}
                    value={draftBody}
                    onChange={(event) => setDraftBody(event.target.value)}
                    placeholder="Describe the change..."
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setDraftPin(null)}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={busy}
                    disabled={!reviewerName.trim() || !draftBody.trim()}
                  >
                    <Send className="size-3.5" aria-hidden="true" />
                    <span>Post</span>
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <h2 className="text-sm font-semibold text-foreground">
            Comments ({clientReview.pins.length})
          </h2>
          {clientReview.pins.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Click the prototype canvas to leave the first comment.
            </p>
          ) : (
            clientReview.pins.map((pin) => (
              <Card key={pin.id} className="gap-1.5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    #{pin.num} · {pin.reviewerName}
                  </span>
                  <Badge variant={pin.state === "resolved" ? "ok" : "secondary"}>
                    {pin.state.replace(/_/g, " ")}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{pin.body}</p>
              </Card>
            ))
          )}
        </div>
      </div>
    </main>
  );
}
