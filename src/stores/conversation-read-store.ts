import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface ConversationReadState {
  seenUpdates: Record<string, string>;
  markRead: (conversationId: string, updatedAt: string) => void;
}

export const useConversationReadStore = create<ConversationReadState>()(
  persist(
    (set) => ({
      seenUpdates: {},
      markRead: (conversationId, updatedAt) =>
        set((state) =>
          state.seenUpdates[conversationId] === updatedAt
            ? state
            : {
                seenUpdates: {
                  ...state.seenUpdates,
                  [conversationId]: updatedAt,
                },
              },
        ),
    }),
    {
      name: "openhands-conversation-read-state",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ seenUpdates: state.seenUpdates }),
    },
  ),
);
