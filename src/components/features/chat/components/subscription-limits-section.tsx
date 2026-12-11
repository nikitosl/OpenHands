import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSubscriptionLimits } from "#/hooks/query/use-subscription-limits";
import { I18nKey } from "#/i18n/declaration";
import { Divider } from "#/ui/divider";
import { cn } from "#/utils/utils";
import {
  formatPeriod,
  formatPlanName,
  formatResetTime,
  getLimitErrorKey,
  PROVIDER_APP,
  type LimitWindow,
  type LimitWindowKind,
  type ProviderLimits,
} from "#/utils/subscription-limits";
import { getContextFillTone } from "#/components/features/conversation/usage-panel/context-meter";

const PROVIDER_NAME = {
  claude: "Claude",
  codex: "Codex",
  opencode: "OpenCode",
} as const;

const WINDOW_LABEL: Record<LimitWindowKind, I18nKey> = {
  five_hour: I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_FIVE_HOUR,
  weekly_all_models: I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_WEEKLY_ALL_MODELS,
  weekly: I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_WEEKLY,
  requests: I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_REQUESTS,
  tokens: I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_TOKENS,
};

const TONE_BAR_CLASS = {
  neutral: "bg-status-success",
  warning: "bg-feedback-warning",
  danger: "bg-status-error",
} as const;

const TONE_LABEL_CLASS = {
  neutral: "text-muted",
  warning: "text-feedback-warning",
  danger: "text-feedback-error",
} as const;

/** Usage bar that turns from green to yellow to red as it fills. */
export function UsageBar({
  percent,
  testId,
}: {
  percent: number;
  testId: string;
}) {
  return (
    <div className="relative h-1.5 w-full rounded-full border border-context-window-track bg-tertiary">
      <span
        data-testid={testId}
        className={cn(
          "absolute inset-y-0 left-0 w-(--limit-fill-width) rounded-full",
          TONE_BAR_CLASS[getContextFillTone(percent)],
        )}
        style={
          {
            "--limit-fill-width": `${Math.min(100, Math.max(0, percent))}%`,
          } as React.CSSProperties
        }
      />
    </div>
  );
}

function LimitRow({
  window: limit,
  now,
}: {
  window: LimitWindow;
  now: number;
}) {
  const { t, i18n } = useTranslation("openhands");
  // A window whose reset has passed is empty until the next refresh. Bifrost
  // checks a limit before the request, so usage may exceed the maximum.
  const ended = limit.resetsAt <= now;
  const percent = ended ? 0 : Math.min(100, limit.usedPercent);
  const tone = getContextFillTone(percent);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-foreground">
          {t(WINDOW_LABEL[limit.kind], {
            period: limit.period && formatPeriod(limit.period, i18n.language),
          })}
        </span>
        <span
          data-testid="subscription-limit-value"
          className={cn("shrink-0 text-xs", TONE_LABEL_CLASS[tone])}
        >
          {!ended &&
            `${t(I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_RESETS, {
              time: formatResetTime(limit.resetsAt, now, i18n.language),
            })} · `}
          {Math.round(percent)}%
        </span>
      </div>
      <UsageBar percent={percent} testId="subscription-limit-bar-fill" />
    </div>
  );
}

export function ProviderLimitsBlock({
  provider,
  now,
}: {
  provider: ProviderLimits;
  now: number;
}) {
  const { t } = useTranslation("openhands");
  const name = PROVIDER_NAME[provider.id];
  const plan = formatPlanName(provider.plan);

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold text-foreground">
        {plan ? `${name} · ${plan}` : name}
      </span>
      {provider.error && (
        <span className="text-xs text-muted">
          {t(getLimitErrorKey(provider.error), {
            provider: PROVIDER_APP[provider.id],
          })}
        </span>
      )}
      {/* Windows come in a fixed order; Bifrost may report two of the
          same kind and length from different sources. */}
      {provider.windows.map((limit, index) => (
        <LimitRow key={index} window={limit} now={now} />
      ))}
    </div>
  );
}

export function SubscriptionLimitsSection() {
  const { t } = useTranslation("openhands");
  const { data, fetchedAt, isLoading, enabled } = useSubscriptionLimits();
  // Limits refresh every five minutes, but a window may end sooner (Bifrost's
  // is 30 seconds). Tick while the popover shows this section.
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!enabled) {
    return null;
  }

  return (
    <>
      <Divider inset="menu" />
      <div
        data-testid="subscription-limits-section"
        aria-label={t(I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS)}
        className="flex flex-col gap-3 px-2 py-1.5"
      >
        {isLoading || !data
          ? Object.values(PROVIDER_NAME).map((name) => (
              <div key={name} className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-foreground">
                  {name}
                </span>
                <div
                  data-testid="subscription-limits-skeleton"
                  className="h-2.5 animate-pulse rounded bg-tertiary"
                />
              </div>
            ))
          : data.map((provider) => (
              <ProviderLimitsBlock
                key={provider.id}
                provider={provider}
                now={Math.max(clock, fetchedAt)}
              />
            ))}
      </div>
    </>
  );
}
