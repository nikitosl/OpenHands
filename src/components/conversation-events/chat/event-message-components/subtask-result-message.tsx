import { useTranslation } from "react-i18next";
import { NavigationLink } from "#/components/shared/navigation-link";
import { ConversationAgentTag } from "#/components/features/conversation-panel/conversation-agent-tag";
import { I18nKey } from "#/i18n/declaration";
import type { SubtaskReport } from "../event-content-helpers/subtask-report";

const STATUS_LABEL_KEYS: Record<string, I18nKey> = {
  finished: I18nKey.SUBTASK$STATUS_FINISHED,
  error: I18nKey.SUBTASK$STATUS_ERROR,
  stuck: I18nKey.SUBTASK$STATUS_ERROR,
  paused: I18nKey.SUBTASK$STATUS_STOPPED,
  idle: I18nKey.SUBTASK$STATUS_STOPPED,
};

/** A grey card for a delegated subtask's result in the lead conversation. */
export function SubtaskResultMessage({ report }: { report: SubtaskReport }) {
  const { t } = useTranslation("openhands");
  const statusKey = STATUS_LABEL_KEYS[report.status];
  return (
    <div
      data-testid="subtask-result-card"
      className="mt-6 w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm"
    >
      <div className="flex items-center gap-2">
        <span className="truncate font-medium text-contrast">
          {report.title ?? t(I18nKey.SUBTASK$UNTITLED)}
        </span>
        <ConversationAgentTag agentKind="acp" acpServer={report.agent} />
        <span
          data-testid="subtask-result-status"
          data-status={report.status}
          className="ml-auto shrink-0 text-xs text-muted"
        >
          {statusKey ? t(statusKey) : report.status}
        </span>
      </div>
      {report.result ? (
        <div className="mt-1.5 whitespace-pre-wrap text-contrast message-word-break">
          {report.result}
        </div>
      ) : null}
      <NavigationLink
        to={`/conversations/${report.conversationId}`}
        className="mt-1.5 inline-block text-xs text-muted underline-offset-2 hover:text-contrast hover:underline"
      >
        {t(I18nKey.SUBTASK$OPEN_CONVERSATION)}
      </NavigationLink>
    </div>
  );
}
