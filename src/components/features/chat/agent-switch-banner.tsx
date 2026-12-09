import { useTranslation } from "react-i18next";
import { BrandButton } from "#/components/features/settings/brand-button";
import { LoadingSpinner } from "#/components/shared/loading-spinner";
import { useAgentSwitchStore } from "#/stores/agent-switch-store";
import { I18nKey } from "#/i18n/declaration";

/** Shown above the composer while the old agent refreshes its handoff
 * before the task moves to another agent. */
export function AgentSwitchBanner({
  conversationId,
}: {
  conversationId: string;
}) {
  const { t } = useTranslation("openhands");
  const pending = useAgentSwitchStore((state) => state.pending);
  if (pending?.conversationId !== conversationId) return null;

  return (
    <div
      role="status"
      data-testid="agent-switch-banner"
      className="mx-2.5 flex items-center gap-3 rounded-t-2xl border border-b-0 border-border-subtle bg-base-secondary px-3 py-2 text-sm"
    >
      <LoadingSpinner size="small" />
      <span className="min-w-0 flex-1">
        {t(I18nKey.CHAT$AGENT_SWITCH_WAITING, {
          from: pending.fromAgent,
          to: pending.toAgent,
        })}
      </span>
      <BrandButton
        testId="agent-switch-skip-wait"
        type="button"
        variant="secondary"
        onClick={pending.skipWait}
      >
        {t(I18nKey.CHAT$AGENT_SWITCH_SKIP_WAIT)}
      </BrandButton>
      <BrandButton
        testId="agent-switch-banner-cancel"
        type="button"
        variant="tertiary"
        onClick={pending.cancel}
      >
        {t(I18nKey.BUTTON$CANCEL)}
      </BrandButton>
    </div>
  );
}
