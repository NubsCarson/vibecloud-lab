import { useState } from "react";
import { Fingerprint, Mail, Sparkles } from "lucide-react";
import { Alert, Button, Card, Input, Label, Separator } from "@repo/ui";
import type { ScreenProps } from "../state/store.ts";

const OAUTH_PROVIDERS: readonly string[] = ["GitHub", "Google", "Apple"];

export function SignInScreen({ snapshot, store }: ScreenProps) {
  const { route, homePrompt, busy, errorAlert, toast } = snapshot;
  const [email, setEmail] = useState("");
  const [magicToken, setMagicToken] = useState<string | null>(null);
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const deviceCode = route.params.code ?? null;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 py-4 sm:py-10">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {deviceCode
            ? "Confirm terminal sign-in"
            : route.params.mode === "join"
              ? "Create your VibeCloud account"
              : "Sign in to VibeCloud"}
        </h1>
        <p className="text-xs text-muted-foreground">
          $5 of usage for 30 days, no card required. Granted once per verified email.
        </p>
      </div>

      {homePrompt.trim().length > 0 && (
        <Alert variant="info">
          <p className="text-xs">
            Your prompt is kept ready: <strong className="text-foreground">“{homePrompt}”</strong>
          </p>
        </Alert>
      )}

      {errorAlert && <Alert variant="destructive">{errorAlert}</Alert>}
      {toast && !errorAlert && <Alert variant="ok">{toast}</Alert>}

      {deviceCode && (
        <Card className="gap-4 p-5 text-center">
          <p className="text-xs text-muted-foreground">Confirm the code shown in your terminal</p>
          <div className="font-mono text-3xl font-medium tracking-widest text-foreground">
            {deviceCode}
          </div>
          <Button
            variant="primary"
            size="md"
            loading={busy}
            onClick={() => void store.confirmDeviceCode(deviceCode)}
          >
            Confirm device code
          </Button>
        </Card>
      )}

      <Card className="gap-4 p-5">
        <Button
          variant="primary"
          size="lg"
          loading={busy}
          onClick={() => void store.startDemoSession()}
          className="w-full"
        >
          <Sparkles className="size-4" aria-hidden="true" />
          <span>Enter Tidewater Studio Sandbox</span>
        </Button>

        <Separator />

        <Button
          variant="outline"
          size="md"
          loading={busy}
          onClick={() => void store.signInWithPasskey("unknown-passkey")}
          className="w-full"
        >
          <Fingerprint className="size-4" aria-hidden="true" />
          <span>Sign in with passkey</span>
        </Button>

        <div className="grid grid-cols-3 gap-2">
          {OAUTH_PROVIDERS.map((provider) => (
            <Button
              key={provider}
              variant="outline"
              size="sm"
              loading={busy}
              onClick={() => void store.startDemoSession()}
            >
              {provider}
            </Button>
          ))}
        </div>

        <Separator />

        {sentEmail ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5 text-xs">
              <strong className="text-foreground">Check your email</strong>
              <span className="text-muted-foreground">
                One-time link sent to {sentEmail} (expires in 15 minutes; resending invalidates
                prior links).
              </span>
            </div>
            {magicToken && (
              <Button
                variant="primary"
                size="sm"
                loading={busy}
                onClick={() => void store.verifyMagicLink(magicToken)}
              >
                Open magic link (local sandbox)
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSentEmail(null);
                setMagicToken(null);
              }}
            >
              Use another email
            </Button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const clean = email.trim();
              if (!clean) return;
              void store.sendMagicLink(clean).then((res) => {
                if (res.sent) {
                  setSentEmail(clean);
                  setMagicToken(res.token ?? null);
                }
              });
            }}
          >
            <Label htmlFor="signin-email-input">Magic email link</Label>
            <div className="flex gap-2">
              <Input
                id="signin-email-input"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
              <Button type="submit" variant="outline" size="md" loading={busy} disabled={!email.trim()}>
                <Mail className="size-3.5" aria-hidden="true" />
                <span>Email link</span>
              </Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
