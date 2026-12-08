import { useReplySuggestionsStore } from "#/stores/reply-suggestions-store";
import { ReplySuggestion } from "#/types/agent-server/core/events/conversation-state-event";

interface ReplySuggestionsProps {
  conversationId: string;
  /** Replies from the conversation info, until the socket sends newer ones. */
  fallback?: ReplySuggestion[];
  onSend: (text: string) => void;
  onInsert: (text: string) => void;
}

/** One-click replies above the composer while the agent waits for an answer. */
export function ReplySuggestions({
  conversationId,
  fallback,
  onSend,
  onInsert,
}: ReplySuggestionsProps) {
  const pushed = useReplySuggestionsStore(
    (state) => state.byConversation[conversationId],
  );
  const setSuggestions = useReplySuggestionsStore(
    (state) => state.setSuggestions,
  );
  const suggestions = pushed ?? fallback ?? [];

  if (suggestions.length === 0) return null;

  const choose = (suggestion: ReplySuggestion) => {
    if (!suggestion.send) {
      onInsert(suggestion.text);
      return;
    }
    setSuggestions(conversationId, []);
    onSend(suggestion.text);
  };

  return (
    <div
      data-testid="reply-suggestions"
      className="flex flex-wrap gap-2 px-1 pb-2"
    >
      {suggestions.map((suggestion) => (
        <button
          key={suggestion.text}
          type="button"
          onClick={() => choose(suggestion)}
          className="rounded-full border border-border bg-base-secondary px-3.5 py-1.5 text-sm text-content hover:border-warning hover:bg-tertiary"
        >
          {suggestion.text.trim()}
        </button>
      ))}
    </div>
  );
}
