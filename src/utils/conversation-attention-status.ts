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
  conversation: Pick<AppConversation, "id" | "execution_status" | "updated_at">,
  seenUpdates: Readonly<Record<string, string>>,
): ConversationAttentionStatus | null {
  switch (conversation.execution_status) {
    case ExecutionStatus.IDLE:
    case ExecutionStatus.WAITING_FOR_CONFIRMATION:
    case ExecutionStatus.PAUSED:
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

const STATUS_PRIORITY: readonly ConversationAttentionStatus[] = [
  "attention",
  "unread",
  "working",
];

export function getGroupAttentionStatus(
  conversations: readonly Pick<
    AppConversation,
    "id" | "execution_status" | "updated_at"
  >[],
  seenUpdates: Readonly<Record<string, string>>,
): ConversationAttentionStatus | null {
  const statuses = new Set(
    conversations.map((conversation) =>
      getConversationAttentionStatus(conversation, seenUpdates),
    ),
  );
  return STATUS_PRIORITY.find((status) => statuses.has(status)) ?? null;
}
