import { I18nKey } from "#/i18n/declaration";

export type ProviderId = "claude" | "codex";
export type LimitWindowKind = "five_hour" | "weekly_all_models" | "weekly";

export interface LimitWindow {
  kind: LimitWindowKind;
  usedPercent: number;
  /** Epoch milliseconds. */
  resetsAt: number;
}

export interface ProviderLimits {
  id: ProviderId;
  plan: string | null;
  /** Error code from the script (`not_signed_in`, `expired`, ...), or null. */
  error: string | null;
  windows: LimitWindow[];
}

const PROVIDERS: ProviderId[] = ["claude", "codex"];
const WINDOW_KINDS: LimitWindowKind[] = [
  "five_hour",
  "weekly_all_models",
  "weekly",
];
const PLAN_NAMES = ["enterprise", "business", "team", "max", "pro", "plus"];

// Runs on the local Agent Server, which has the user's Claude Code and Codex
// sign-ins. Both usage endpoints are undocumented; they are the ones Claude
// Code and Codex use for their own limit displays. The script prints only
// percentages, reset times and error codes: credentials stay inside it, and
// every failure path reduces to an error code. Tokens are never refreshed here
// because rotating them would invalidate the CLIs' stored sign-ins.
const SUBSCRIPTION_LIMITS_SCRIPT = String.raw`
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";

class LimitError extends Error {}
const TIMEOUT_MS = 10000;

function objectAfterKey(text, key) {
  const start = text.indexOf("{", text.indexOf('"' + key + '"'));
  let depth = 0;
  let inString = false;
  for (let i = start; start >= 0 && i < text.length; i += 1) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i += 1;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth += 1;
    else if (c === "}" && (depth -= 1) === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new LimitError("not_signed_in");
}

function claudeCredentials() {
  const file = homedir() + "/.claude/.credentials.json";
  let text;
  try {
    text = existsSync(file)
      ? readFileSync(file, "utf8")
      : execFileSync("security", ["find-generic-password", "-s", "Claude Code-credentials", "-w"], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        }).trim();
  } catch {
    throw new LimitError("not_signed_in");
  }
  // The macOS Keychain may return the value hex-encoded, with a control byte
  // in place of the opening brace, so only the OAuth object is parsed.
  if (/^[0-9a-f]+$/i.test(text)) text = Buffer.from(text, "hex").toString("utf8");
  return objectAfterKey(text, "claudeAiOauth");
}

async function getJson(url, headers) {
  let response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new LimitError("network");
  }
  if (response.status === 401 || response.status === 403) throw new LimitError("expired");
  if (response.status === 429) throw new LimitError("rate_limited");
  if (!response.ok) throw new LimitError("http_error");
  return response.json();
}

async function claude() {
  const creds = claudeCredentials();
  if (!creds.accessToken) throw new LimitError("not_signed_in");
  if (creds.expiresAt && creds.expiresAt < Date.now()) throw new LimitError("expired");
  const usage = await getJson("https://api.anthropic.com/api/oauth/usage", {
    Authorization: "Bearer " + creds.accessToken,
    "anthropic-beta": "oauth-2025-04-20",
  });
  const windows = [
    ["five_hour", usage.five_hour],
    ["weekly_all_models", usage.seven_day],
  ]
    .filter(([, w]) => w && typeof w.utilization === "number")
    .map(([kind, w]) => ({ kind, usedPercent: w.utilization, resetsAt: Date.parse(w.resets_at) }));
  return { id: "claude", plan: creds.subscriptionType ?? null, windows };
}

async function codex() {
  let tokens;
  try {
    tokens = JSON.parse(readFileSync(homedir() + "/.codex/auth.json", "utf8")).tokens;
  } catch {
    throw new LimitError("not_signed_in");
  }
  if (!tokens?.access_token) throw new LimitError("not_signed_in");
  const usage = await getJson("https://chatgpt.com/backend-api/wham/usage", {
    Authorization: "Bearer " + tokens.access_token,
    "ChatGPT-Account-Id": tokens.account_id ?? "",
    "User-Agent": "codex-cli",
  });
  const kinds = { 18000: "five_hour", 604800: "weekly" };
  const windows = [usage.rate_limit?.primary_window, usage.rate_limit?.secondary_window]
    .filter((w) => w && kinds[w.limit_window_seconds] && typeof w.used_percent === "number")
    .map((w) => ({ kind: kinds[w.limit_window_seconds], usedPercent: w.used_percent, resetsAt: w.reset_at * 1000 }));
  return { id: "codex", plan: usage.plan_type ?? null, windows };
}

const settle = (id, load) =>
  load().catch((error) => ({ id, error: error instanceof LimitError ? error.message : "unavailable" }));

const providers = await Promise.all([settle("claude", claude), settle("codex", codex)]);
console.log(JSON.stringify({ providers }));
`;

export const SUBSCRIPTION_LIMITS_COMMAND = [
  "NODE_USE_ENV_PROXY=1 node --no-warnings --input-type=module <<'OH_SUBSCRIPTION_LIMITS'",
  SUBSCRIPTION_LIMITS_SCRIPT.trim(),
  "OH_SUBSCRIPTION_LIMITS",
].join("\n");

const unavailable = (id: ProviderId): ProviderLimits => ({
  id,
  plan: null,
  error: "unavailable",
  windows: [],
});

function parseWindow(value: unknown): LimitWindow | null {
  if (!value || typeof value !== "object") return null;
  const { kind, usedPercent, resetsAt } = value as Record<string, unknown>;
  if (
    !WINDOW_KINDS.includes(kind as LimitWindowKind) ||
    typeof usedPercent !== "number" ||
    typeof resetsAt !== "number" ||
    Number.isNaN(resetsAt)
  ) {
    return null;
  }
  return { kind: kind as LimitWindowKind, usedPercent, resetsAt };
}

export function parseSubscriptionLimits(stdout: string): ProviderLimits[] {
  let providers: unknown;
  try {
    providers = JSON.parse(stdout)?.providers;
  } catch {
    return PROVIDERS.map(unavailable);
  }
  const entries = Array.isArray(providers) ? providers : [];
  return PROVIDERS.map((id) => {
    const entry = entries.find((item) => item?.id === id);
    if (!entry) return unavailable(id);
    return {
      id,
      plan: typeof entry.plan === "string" ? entry.plan : null,
      error: typeof entry.error === "string" ? entry.error : null,
      windows: Array.isArray(entry.windows)
        ? entry.windows
            .map(parseWindow)
            .filter((w: LimitWindow | null): w is LimitWindow => w !== null)
        : [],
    };
  });
}

// Failures that pass by themselves; the last known numbers stay meaningful.
const TRANSIENT_ERRORS = ["rate_limited", "network", "http_error"];

/** Keep a provider's previous windows when its re-check failed transiently. */
export function keepLastKnownLimits(
  next: ProviderLimits[],
  previous: ProviderLimits[] | undefined,
): ProviderLimits[] {
  return next.map((provider) => {
    const known = previous?.find((item) => item.id === provider.id);
    return provider.error &&
      TRANSIENT_ERRORS.includes(provider.error) &&
      known?.windows.length
      ? known
      : provider;
  });
}

const ERROR_KEY: Record<string, I18nKey> = {
  not_signed_in: I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_SIGN_IN,
  expired: I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_EXPIRED,
  rate_limited: I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_RATE_LIMITED,
};

/** The app whose sign-in the limits come from, for error messages. */
export const PROVIDER_APP: Record<ProviderId, string> = {
  claude: "Claude Code",
  codex: "Codex",
};

export const getLimitErrorKey = (error: string): I18nKey =>
  ERROR_KEY[error] ?? I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE;

export function formatPlanName(raw: string | null): string | null {
  const words = raw?.toLowerCase().split(/[_\s-]+/) ?? [];
  const plan = PLAN_NAMES.find((name) => words.includes(name));
  return plan ? plan[0].toUpperCase() + plan.slice(1) : null;
}

const MINUTE_MS = 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * MINUTE_MS;

export function formatResetTime(
  resetsAt: number,
  now: number,
  locale: string,
): string {
  const time = {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  } as const;
  const reset = new Date(Math.round(resetsAt / MINUTE_MS) * MINUTE_MS);
  let options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  if (reset.toDateString() === new Date(now).toDateString()) {
    options = time;
  } else if (resetsAt - now < WEEK_MS) {
    options = { weekday: "short", ...time };
  }
  return new Intl.DateTimeFormat(locale, options).format(reset);
}
