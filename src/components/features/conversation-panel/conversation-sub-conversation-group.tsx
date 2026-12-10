import React from "react";
import { useTranslation } from "react-i18next";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";
import { I18nKey } from "#/i18n/declaration";
import type { NestedConversationRow } from "./conversation-panel-list-helpers";

/** What a parent row needs to draw its own expand chevron and child dots. */
export interface SubConversationRowState {
  expanded: boolean;
  onToggle: () => void;
  regionId: string;
  children: readonly AppConversation[];
}

type RenderRow = (
  conversation: AppConversation,
  subConversations?: SubConversationRowState,
) => React.ReactNode;

interface ConversationSubConversationGroupProps {
  conversation: AppConversation;
  subConversations: NestedConversationRow[];
  expandedIds: ReadonlySet<string>;
  onToggle: (conversationId: string) => void;
  renderParent: RenderRow;
  renderChild: RenderRow;
}

/**
 * Renders a conversation row followed, when its children are expanded, by
 * its server-linked children. The expand control lives on the parent row
 * itself (see `SubConversationRowState`).
 */
export function ConversationSubConversationGroup({
  conversation,
  subConversations,
  expandedIds,
  onToggle,
  renderParent,
  renderChild,
}: ConversationSubConversationGroupProps) {
  const { t } = useTranslation("openhands");
  const count = subConversations.length;
  const expanded = expandedIds.has(conversation.id);
  const regionId = `conversation-sub-conversations-region-${conversation.id}`;

  return (
    <div>
      {renderParent(
        conversation,
        count > 0
          ? {
              expanded,
              onToggle: () => onToggle(conversation.id),
              regionId,
              children: subConversations.map((row) => row.conversation),
            }
          : undefined,
      )}
      {count > 0 && expanded ? (
        <div
          id={regionId}
          role="group"
          aria-label={t(I18nKey.CONVERSATION_PANEL$SUB_CONVERSATIONS, {
            count,
          })}
          data-testid={`conversation-sub-conversations-${conversation.id}`}
          className="ml-4 border-l border-border pl-1"
        >
          {subConversations.map((row) => (
            <ConversationSubConversationGroup
              key={row.conversation.id}
              conversation={row.conversation}
              subConversations={row.children}
              expandedIds={expandedIds}
              onToggle={onToggle}
              renderParent={renderChild}
              renderChild={renderChild}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
