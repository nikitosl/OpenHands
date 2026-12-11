import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import { I18nKey } from "#/i18n/declaration";

export type ConversationAttentionStatus = "attention" | "unread" | "working";

export const CONVERSATION_ATTENTION_LABEL_KEYS: Record<
  ConversationAttentionStatus,
  I18nKey
> = {
  attention: I18nKey.PROJECTS$GROUP_NEEDS_YOU,
  unread: I18nKey.CONVERSATION_PANEL$STATUS_UNREAD,
  working: I18nKey.COMMON$WORKING,
};

export function getConversationAttentionStatus(
  conversation: Pick<
    AppConversation,
    "id" | "execution_status" | "updated_at" | "waiting_for_answer"
  >,
  seenUpdates: Readonly<Record<string, string>>,
  markedUnread: Readonly<Record<string, true>> = {},
): ConversationAttentionStatus | null {
  if (conversation.waiting_for_answer) return "attention";
  if (
    markedUnread[conversation.id] &&
    conversation.execution_status !== ExecutionStatus.RUNNING
  ) {
    return "unread";
  }
  // IDLE (a new empty session) and PAUSED (stopped by the user) ask for
  // nothing, so they fall through to no dot.
  switch (conversation.execution_status) {
    case ExecutionStatus.WAITING_FOR_CONFIRMATION:
    case ExecutionStatus.ERROR:
    case ExecutionStatus.STUCK:
      return "attention";
    case ExecutionStatus.FINISHED:
      return seenUpdates[conversation.id] === conversation.updated_at
        ? null
        : "unread";
    case ExecutionStatus.RUNNING:
      return "working";
    default:
      return null;
  }
}
