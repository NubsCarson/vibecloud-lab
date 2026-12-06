export function formatUsd(cents: number, alwaysShowCents = true): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const formatted =
    !alwaysShowCents && rem === 0
      ? `$${dollars.toLocaleString("en-US")}`
      : `$${dollars.toLocaleString("en-US")}.${String(rem).padStart(2, "0")}`;
  return negative ? `-${formatted}` : formatted;
}

export function formatAgo(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function vendorShortMark(vendor: string): string {
  const normalized = vendor.toLowerCase();
  if (normalized.includes("claude")) return "CL";
  if (normalized.includes("codex")) return "CX";
  if (normalized.includes("anti")) return "AG";
  if (normalized.includes("grok")) return "GB";
  if (normalized.includes("muse")) return "MU";
  return vendor.slice(0, 2).toUpperCase();
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "VC";
  if (parts.length === 1) return (parts[0] ?? "VC").slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
}
