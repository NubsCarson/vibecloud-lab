export interface MagicLinkEmailInput {
  readonly to: string;
  readonly token: string;
  readonly expiresInMinutes: number;
}

export interface MagicLinkEmailOutcome {
  readonly delivered: boolean;
  readonly mode: "live" | "sandbox";
  readonly provider: "resend" | "sandbox";
  readonly messageId: string | null;
  readonly magicLinkUrl: string;
  readonly error?: string;
}

export interface EmailDeliveryAdapter {
  readonly mode: "live" | "sandbox";
  sendMagicLink(input: MagicLinkEmailInput): Promise<MagicLinkEmailOutcome>;
}

export interface CreateEmailDeliveryAdapterOptions {
  readonly resendApiKey?: string | null;
  readonly emailFrom?: string | null;
  readonly appBaseUrl: string;
  readonly fetchImpl?: typeof fetch;
}

interface ResendSendResponse {
  readonly id?: string;
  readonly message?: string;
}

const RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 8000;

export function createEmailDeliveryAdapter(
  options: CreateEmailDeliveryAdapterOptions,
): EmailDeliveryAdapter {
  const apiKey = options.resendApiKey?.trim() ?? "";
  const fromAddress = options.emailFrom?.trim() ?? "";
  const baseUrl = options.appBaseUrl.replace(/\/+$/, "");
  const configured = apiKey.length > 0 && fromAddress.length > 0;
  const fetchFn = options.fetchImpl ?? ((req, init) => fetch(req, init));

  return {
    mode: configured ? "live" : "sandbox",
    async sendMagicLink(input: MagicLinkEmailInput): Promise<MagicLinkEmailOutcome> {
      const magicLinkUrl = `${baseUrl}/#signin?token=${encodeURIComponent(input.token)}`;
      if (!configured) {
        return {
          delivered: true,
          mode: "sandbox",
          provider: "sandbox",
          messageId: `snd_${String(Date.now())}`,
          magicLinkUrl,
        };
      }

      const subject = "Sign in to VibeCloud";
      const text = [
        "Sign in to VibeCloud with your single-use link:",
        "",
        magicLinkUrl,
        "",
        `This link expires in ${String(input.expiresInMinutes)} minutes. Requesting another link immediately invalidates this one.`,
      ].join("\n");
      const html = [
        "<div style=\"font-family:Inter,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#111827;\">",
        "<h2 style=\"margin:0 0 12px;font-size:20px;\">Sign in to VibeCloud</h2>",
        "<p style=\"margin:0 0 20px;line-height:1.5;\">Use this single-use link to sign in to your workspace:</p>",
        `<p style="margin:0 0 20px;"><a href="${magicLinkUrl}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#111827;color:#ffffff;text-decoration:none;font-weight:600;">Sign in to VibeCloud</a></p>`,
        `<p style="margin:0;font-size:13px;color:#4b5563;">Expires in ${String(input.expiresInMinutes)} minutes. Requesting a new link immediately invalidates this one.</p>`,
        "</div>",
      ].join("");

      try {
        const res = await fetchFn(RESEND_API_URL, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [input.to],
            subject,
            text,
            html,
          }),
          signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
        });
        const body = (await res.json().catch(() => ({}))) as ResendSendResponse;
        if (!res.ok) {
          return {
            delivered: false,
            mode: "live",
            provider: "resend",
            messageId: null,
            magicLinkUrl,
            error: body.message ?? `Resend returned HTTP ${String(res.status)}`,
          };
        }
        return {
          delivered: true,
          mode: "live",
          provider: "resend",
          messageId: body.id ?? `resend_${String(Date.now())}`,
          magicLinkUrl,
        };
      } catch (error) {
        return {
          delivered: false,
          mode: "live",
          provider: "resend",
          messageId: null,
          magicLinkUrl,
          error: error instanceof Error ? error.message : "Failed to send magic-link email",
        };
      }
    },
  };
}
