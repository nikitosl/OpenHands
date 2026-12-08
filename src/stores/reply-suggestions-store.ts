import { create } from "zustand";
import { devtools } from "zustand/middleware";
import { ReplySuggestion } from "#/types/agent-server/core/events/conversation-state-event";

interface ReplySuggestionsState {
  /**
   * Latest offered replies per conversation, fed by reply_suggestions
   * state-update events. A missing entry means none arrived over the socket.
   */
  byConversation: Record<string, ReplySuggestion[]>;
}

interface ReplySuggestionsActions {
  /** Replace the offered replies for a conversation. */
  setSuggestions: (
    conversationId: string,
    suggestions: ReplySuggestion[],
  ) => void;
}

type ReplySuggestionsStore = ReplySuggestionsState & ReplySuggestionsActions;

const initialState: ReplySuggestionsState = { byConversation: {} };

export const useReplySuggestionsStore = create<ReplySuggestionsStore>()(
  devtools(
    (set) => ({
      ...initialState,
      setSuggestions: (conversationId, suggestions) =>
        set((s) => ({
          byConversation: {
            ...s.byConversation,
            [conversationId]: suggestions,
          },
        })),
    }),
    { name: "ReplySuggestionsStore" },
  ),
);
