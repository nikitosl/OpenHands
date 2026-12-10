import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface ConversationReadState {
  seenUpdates: Record<string, string>;
  /** Sessions the user marked unread; cleared when the session is opened. */
  markedUnread: Record<string, true>;
  markRead: (conversationId: string, updatedAt: string) => void;
  setMarkedUnread: (conversationId: string, marked: boolean) => void;
}

export const useConversationReadStore = create<ConversationReadState>()(
  persist(
    (set) => ({
      seenUpdates: {},
      markedUnread: {},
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
      setMarkedUnread: (conversationId, marked) =>
        set((state) => {
          if (Boolean(state.markedUnread[conversationId]) === marked) {
            return state;
          }
          const { [conversationId]: _removed, ...rest } = state.markedUnread;
          return {
            markedUnread: marked ? { ...rest, [conversationId]: true } : rest,
          };
        }),
    }),
    {
      name: "openhands-conversation-read-state",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        seenUpdates: state.seenUpdates,
        markedUnread: state.markedUnread,
      }),
    },
  ),
);
