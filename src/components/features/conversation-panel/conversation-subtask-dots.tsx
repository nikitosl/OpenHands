import { useTranslation } from "react-i18next";
import { cn } from "#/utils/utils";
import { useConversationReadStore } from "#/stores/conversation-read-store";
import {
  CONVERSATION_ATTENTION_LABEL_KEYS,
  getConversationAttentionStatus,
} from "#/utils/conversation-attention-status";
import type { ExecutionStatus } from "#/types/agent-server/core/base/common";

export interface SubtaskDotState {
  id: string;
  executionStatus: ExecutionStatus | null | undefined;
  waitingForAnswer?: boolean;
  updatedAt: string;
  isArchived: boolean;
}

interface ConversationSubtaskDotsProps {
  parentId?: string;
  subtasks: readonly SubtaskDotState[];
}

/**
 * One small dot per child of a collapsed parent row, coloured like the dot
 * the child's own row shows. A child whose row shows no dot (read, archived)
 * still gets a neutral grey one so the count stays visible.
 */
export function ConversationSubtaskDots({
  parentId,
  subtasks,
}: ConversationSubtaskDotsProps) {
  const { t } = useTranslation("openhands");
  const seenUpdates = useConversationReadStore((state) => state.seenUpdates);
  const markedUnread = useConversationReadStore((state) => state.markedUnread);

  return (
    <span
      data-testid={`conversation-subtask-dots-${parentId}`}
      className="flex shrink-0 items-center gap-0.5"
    >
      {subtasks.map((subtask) => {
        const status = subtask.isArchived
          ? null
          : getConversationAttentionStatus(
              {
                id: subtask.id,
                execution_status: subtask.executionStatus ?? null,
                updated_at: subtask.updatedAt,
                waiting_for_answer: subtask.waitingForAnswer,
              },
              seenUpdates,
              markedUnread,
            );
        return (
          <span
            key={subtask.id}
            data-testid="conversation-subtask-dot"
            data-conversation-id={subtask.id}
            data-status={status ?? "none"}
            title={
              status ? t(CONVERSATION_ATTENTION_LABEL_KEYS[status]) : undefined
            }
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              status === "attention" && "bg-attention-dot",
              status === "unread" && "bg-unread-dot",
              status === "working" && "bg-contrast",
              status === null && "bg-tertiary",
            )}
          />
        );
      })}
    </span>
  );
}
