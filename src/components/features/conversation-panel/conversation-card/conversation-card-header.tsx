import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import { SandboxStatus } from "#/api/conversation-service/agent-server-conversation-service.types";
import { isMissingSandboxStatus } from "#/utils/conversation-archive-status";
import { ConversationCardTitle } from "./conversation-card-title";
import { ConversationStatusDot } from "../conversation-status-dot";
import { ConversationAttentionDot } from "../conversation-attention-dot";

interface ConversationCardHeaderProps {
  title: string;
  titlePending?: boolean;
  titleMode: "view" | "edit";
  onTitleSave: (title: string) => void;
  executionStatus?: ExecutionStatus | null;
  waitingForAnswer?: boolean;
  isStarting?: boolean;
  sandboxStatus?: SandboxStatus | null;
  /**
   * The row's effective archived state (explicit archive or missing runtime).
   * Dims the title and grays the status dot so both agree with the "Archived"
   * chip. Defaults to the runtime-derived case for callers that only know the
   * sandbox status.
   */
  isArchived?: boolean;
  conversationId?: string;
  lastUpdatedAt: string;
  isActive?: boolean;
}

export function ConversationCardHeader({
  title,
  titlePending,
  titleMode,
  onTitleSave,
  executionStatus,
  waitingForAnswer,
  isStarting,
  sandboxStatus,
  isArchived,
  conversationId,
  lastUpdatedAt,
  isActive,
}: ConversationCardHeaderProps) {
  const archived = isArchived ?? isMissingSandboxStatus(sandboxStatus);
  return (
    <div className="flex items-center gap-2 flex-1 min-w-0 overflow-hidden">
      <ConversationCardTitle
        title={title}
        titlePending={titlePending}
        titleMode={titleMode}
        onSave={onTitleSave}
        isConversationArchived={archived}
      />
      {archived || isStarting || (!conversationId && executionStatus) ? (
        <div className="flex w-4.5 shrink-0 items-center justify-center">
          <ConversationStatusDot
            executionStatus={executionStatus}
            isStarting={isStarting}
            sandboxStatus={sandboxStatus}
            isArchived={archived}
            showTooltip={false}
          />
        </div>
      ) : conversationId ? (
        <ConversationAttentionDot
          conversationId={conversationId}
          executionStatus={executionStatus}
          waitingForAnswer={waitingForAnswer}
          updatedAt={lastUpdatedAt}
          isActive={isActive}
        />
      ) : null}
    </div>
  );
}
