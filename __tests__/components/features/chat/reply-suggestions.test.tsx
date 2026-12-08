import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "test-utils";
import { ReplySuggestions } from "#/components/features/chat/reply-suggestions";
import { useReplySuggestionsStore } from "#/stores/reply-suggestions-store";

const REPLIES = [
  { text: "Согласовано", send: true },
  { text: "Есть правки: ", send: false },
];

function renderReplies(fallback = REPLIES) {
  const onSend = vi.fn();
  const onInsert = vi.fn();
  renderWithProviders(
    <ReplySuggestions
      conversationId="conv-1"
      fallback={fallback}
      onSend={onSend}
      onInsert={onInsert}
    />,
  );
  return { onSend, onInsert };
}

describe("ReplySuggestions", () => {
  afterEach(() => {
    useReplySuggestionsStore.setState({ byConversation: {} });
  });

  it("offers the replies the conversation came with", () => {
    renderReplies();

    expect(
      screen.getByRole("button", { name: "Согласовано" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Есть правки:" }),
    ).toBeInTheDocument();
  });

  it("shows the replies pushed over the socket instead", () => {
    useReplySuggestionsStore
      .getState()
      .setSuggestions("conv-1", [{ text: "Делай", send: true }]);

    renderReplies();

    expect(screen.getByRole("button", { name: "Делай" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Согласовано" })).toBeNull();
  });

  it("shows nothing once the server cleared the replies", () => {
    useReplySuggestionsStore.getState().setSuggestions("conv-1", []);

    renderReplies();

    expect(screen.queryByRole("button")).toBeNull();
  });

  it("sends a complete reply at once and hides the buttons", async () => {
    const { onSend, onInsert } = renderReplies();

    await userEvent.click(screen.getByRole("button", { name: "Согласовано" }));

    expect(onSend).toHaveBeenCalledWith("Согласовано");
    expect(onInsert).not.toHaveBeenCalled();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("puts a reply to finish into the composer without sending", async () => {
    const { onSend, onInsert } = renderReplies();

    await userEvent.click(screen.getByRole("button", { name: "Есть правки:" }));

    expect(onInsert).toHaveBeenCalledWith("Есть правки: ");
    expect(onSend).not.toHaveBeenCalled();
  });
});
