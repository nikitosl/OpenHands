import { I18nKey } from "#/i18n/declaration";

export type ProviderId = "claude" | "codex" | "opencode";
export type LimitWindowKind =
  "five_hour" | "weekly_all_models" | "weekly" | "requests" | "tokens";

export interface LimitWindow {
  kind: LimitWindowKind;
  usedPercent: number;
  /** Epoch milliseconds. */
  resetsAt: number;
  /** Window length in seconds, for `requests` and `tokens` windows. */
  period?: number;
}

export interface ProviderLimits {
  id: ProviderId;
  plan: string | null;
  /** Error code from the script (`not_signed_in`, `expired`, ...), or null. */
  error: string | null;
  windows: LimitWindow[];
}

const PROVIDERS: ProviderId[] = ["claude", "codex", "opencode"];
const WINDOW_KINDS: LimitWindowKind[] = [
  "five_hour",
  "weekly_all_models",
  "weekly",
  "requests",
  "tokens",
];
const PERIOD_KINDS: LimitWindowKind[] = ["requests", "tokens"];
const PLAN_NAMES = [
  "enterprise",
  "business",
  "team",
  "max",
  "pro",
  "plus",
  "bifrost",
];

// Runs on the local Agent Server, which has the user's Claude Code and Codex
// sign-ins and OpenCode's config. The Claude and Codex usage endpoints are
// undocumented; they are the ones Claude Code and Codex use for their own
// limit displays. OpenCode's limits are the Bifrost rate limits of the
// virtual key in its config, which the key itself may read. The script prints only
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

// Strings are matched first and kept, so comment markers and commas inside
// them survive. Comments go before trailing commas: "a, // x\n}".
const keepStrings = (pattern) => (text) =>
  text.replace(new RegExp('("(?:\\\\.|[^"\\\\])*")|' + pattern, "g"), (match, string) => string ?? "");

function readJsonc(file) {
  const withoutComments = keepStrings("//[^\\n]*|/\\*[\\s\\S]*?\\*/");
  const withoutTrailingCommas = keepStrings(",(?=\\s*[}\\]])");
  return JSON.parse(withoutTrailingCommas(withoutComments(readFileSync(file, "utf8"))));
}

function opencodeConfig() {
  const dir = homedir() + "/.config/opencode/";
  for (const name of ["opencode.jsonc", "opencode.json"]) {
    if (existsSync(dir + name)) {
      try {
        return readJsonc(dir + name);
      } catch {
        throw new LimitError("unavailable");
      }
    }
  }
  throw new LimitError("no_key");
}

// Bifrost reset durations; a month is 30 days.
const DURATION_SECONDS = { s: 1, m: 60, h: 3600, d: 86400, w: 604800, M: 2592000, Q: 7776000, Y: 31536000 };

function bifrostWindows(limit, now) {
  return ["request", "token"].flatMap((unit) => {
    const max = limit?.[unit + "_max_limit"];
    const duration = /^(\d+)([smhdwMQY])$/.exec(limit?.[unit + "_reset_duration"] ?? "");
    if (!max || !duration) return [];
    const period = Number(duration[1]) * DURATION_SECONDS[duration[2]];
    const resetsAt = Date.parse(limit[unit + "_last_reset"]) + period * 1000;
    // Bifrost resets a counter on the first request after its window ends.
    const ended = !(resetsAt > now);
    return [{
      kind: unit + "s",
      period,
      usedPercent: ended ? 0 : (100 * (limit[unit + "_current_usage"] ?? 0)) / max,
      resetsAt: ended ? now + period * 1000 : resetsAt,
    }];
  });
}

async function opencode() {
  const config = opencodeConfig();
  // "<opencode provider>/<bifrost provider>/<model>"
  const [providerId, upstream, ...model] = String(config.model ?? "").split("/");
  const options = config.provider?.[providerId]?.options ?? {};
  const env = /^\{env:(\w+)\}$/.exec(options.apiKey ?? "");
  const key = env ? process.env[env[1]] : options.apiKey;
  if (!key || !options.baseURL) throw new LimitError("no_key");
  const quota = await getJson(
    options.baseURL.replace(/\/v1\/?$/, "") + "/api/governance/virtual-keys/quota",
    { "x-bf-vk": key },
  );
  const modelName = model.join("/");
  const now = Date.now();
  const windows = [
    quota.rate_limit,
    quota.model_configs?.find((c) => c.model_name === modelName && (!c.provider || c.provider === upstream))?.rate_limit,
    quota.provider_configs?.find((c) => c.provider === upstream)?.rate_limit,
  ].flatMap((limit) => bifrostWindows(limit, now));
  return { id: "opencode", plan: "bifrost", windows };
}

const settle = (id, load) =>
  load().catch((error) => ({ id, error: error instanceof LimitError ? error.message : "unavailable" }));

const providers = await Promise.all([
  settle("claude", claude),
  settle("codex", codex),
  settle("opencode", opencode),
]);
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
  const { kind, usedPercent, resetsAt, period } = value as Record<
    string,
    unknown
  >;
  const needsPeriod = PERIOD_KINDS.includes(kind as LimitWindowKind);
  if (
    !WINDOW_KINDS.includes(kind as LimitWindowKind) ||
    typeof usedPercent !== "number" ||
    typeof resetsAt !== "number" ||
    Number.isNaN(resetsAt) ||
    (needsPeriod && !(typeof period === "number" && period > 0))
  ) {
    return null;
  }
  const window = { kind: kind as LimitWindowKind, usedPercent, resetsAt };
  return needsPeriod ? { ...window, period: period as number } : window;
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
  no_key: I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_NO_KEY,
};

/** The app whose sign-in the limits come from, for error messages. */
export const PROVIDER_APP: Record<ProviderId, string> = {
  claude: "Claude Code",
  codex: "Codex",
  opencode: "OpenCode",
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

const PERIOD_UNITS = [
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
] as const;

/** "hour" for 3600 seconds, "30 seconds" for 30: reads after "per". */
export function formatPeriod(seconds: number, locale: string): string {
  const [unit, size] =
    PERIOD_UNITS.find(([, length]) => seconds % length === 0) ??
    PERIOD_UNITS[3];
  const parts = new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "long",
  }).formatToParts(seconds / size);
  return seconds === size
    ? parts
        .filter((part) => part.type === "unit")
        .map((part) => part.value)
        .join("")
    : parts.map((part) => part.value).join("");
}
