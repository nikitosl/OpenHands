import { create } from "zustand";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import type { CreateConversationVariables } from "#/hooks/mutation/use-create-conversation";
import { pauseConversation } from "#/hooks/mutation/conversation-mutation-utils";
import {
  buildAgentTransferMessage,
  buildHandoffRequestPrompt,
  loadAgentSessionSummary,
  loadUserMessages,
  waitForHandoffReply,
} from "#/utils/agent-transfer";

/** A switch whose old agent is still refreshing its handoff. */
export interface PendingAgentSwitch {
  conversationId: string;
  fromAgent: string;
  toAgent: string;
  /** Stop waiting and switch with the handoff as it is. */
  skipWait: () => void;
  /** Abandon the switch; the old session keeps running. */
  cancel: () => void;
}

interface AgentSwitchStore {
  pending: PendingAgentSwitch | null;
}

export const useAgentSwitchStore = create<AgentSwitchStore>(() => ({
  pending: null,
}));

/**
 * Moves a started conversation to another agent: asks the old agent to update
 * its handoff (bounded wait), creates the new conversation, stops the old one,
 * and starts the new one with the handoff and every user message. Nothing is
 * stopped if the new conversation cannot be created.
 */
export async function runAgentSwitch(options: {
  conversationId: string;
  sourceTitle: string;
  fromAgent: string;
  toAgent: string;
  variables: CreateConversationVariables;
  createConversation: (
    variables: CreateConversationVariables,
  ) => Promise<{ conversation_id: string }>;
  navigate: (path: string) => void;
}): Promise<void> {
  const { conversationId, fromAgent, toAgent } = options;
  const wait = new AbortController();
  let isCancelled = false;
  useAgentSwitchStore.setState({
    pending: {
      conversationId,
      fromAgent,
      toAgent,
      skipWait: () => wait.abort(),
      cancel: () => {
        isCancelled = true;
        wait.abort();
      },
    },
  });

  try {
    const userMessages = await loadUserMessages(conversationId);
    const sentAt = new Date().toISOString();
    await AgentServerConversationService.sendMessage(conversationId, {
      role: "user",
      content: [{ type: "text", text: buildHandoffRequestPrompt(toAgent) }],
    });
    const handoffReply = await waitForHandoffReply(conversationId, sentAt, {
      signal: wait.signal,
    });
    if (isCancelled) return;
    // Read after the handoff wait so the summary covers the handoff reply.
    const sessionSummary = await loadAgentSessionSummary(conversationId);
    if (isCancelled) return;

    const created = await options.createConversation(options.variables);
    // The old agent has normally answered and gone idle; a failed stop must
    // not strand the new conversation without its first message.
    await pauseConversation(conversationId).catch(() => {});
    await AgentServerConversationService.sendMessage(
      created.conversation_id,
      buildAgentTransferMessage({
        sourceTitle: options.sourceTitle,
        fromAgent,
        toAgent,
        handoffReply,
        userMessages,
        sessionSummary,
      }),
    );
    options.navigate(`/conversations/${created.conversation_id}`);
  } finally {
    useAgentSwitchStore.setState({ pending: null });
  }
}
