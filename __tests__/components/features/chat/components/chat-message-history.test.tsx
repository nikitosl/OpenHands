import React from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChatMessageHistory } from "#/components/features/chat/components/chat-message-history";
import { useEventStore } from "#/stores/use-event-store";
import { I18nKey } from "#/i18n/declaration";
import type { MessageEvent } from "#/types/agent-server/core";

const searchEventsMock = vi.fn();
vi.mock("#/api/event-service/event-service.api", () => ({
  default: {
    searchEvents: (...args: unknown[]) => searchEventsMock(...args),
  },
}));

const messageEvent = (
  id: string,
  text: string,
  overrides: Partial<MessageEvent> = {},
): MessageEvent => ({
  id,
  timestamp: "2026-12-05T10:00:00.000Z",
  source: "user",
  llm_message: { role: "user", content: [{ type: "text", text }] },
  activated_skills: [],
  extended_content: [],
  ...overrides,
});

const seedEvents = (events: MessageEvent[]) => {
  act(() => {
    events.forEach((event) => useEventStore.getState().addEvent(event));
  });
};

const openHistory = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    screen.getByRole("button", {
      name: I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY,
    }),
  );
};

describe("ChatMessageHistory", () => {
  beforeEach(() => {
    useEventStore.getState().clearEvents();
    searchEventsMock.mockReset();
    searchEventsMock.mockResolvedValue({ items: [], next_page_id: null });
  });

  it("includes earlier messages the chat has not loaded yet, once each", async () => {
    const user = userEvent.setup();
    const loaded = messageEvent("2", "loaded request", {
      timestamp: "2026-12-05T11:00:00.000Z",
    });
    searchEventsMock.mockResolvedValue({
      items: [loaded, messageEvent("1", "first request of a long session")],
      next_page_id: null,
    });
    seedEvents([loaded]);
    render(<ChatMessageHistory conversationId="conv-1" onSelect={vi.fn()} />);

    await openHistory(user);

    expect(
      await screen.findByRole("option", {
        name: /first request of a long session/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual([
      expect.stringContaining("loaded request"),
      expect.stringContaining("first request of a long session"),
    ]);
    expect(searchEventsMock).toHaveBeenCalledWith(
      "conv-1",
      undefined,
      undefined,
      expect.objectContaining({ kind: "MessageEvent", source: "user" }),
    );
  });

  it("lists only the user's own messages, newest first", async () => {
    const user = userEvent.setup();
    seedEvents([
      messageEvent("1", "first request"),
      messageEvent("2", "agent reply", {
        source: "agent",
        llm_message: {
          role: "assistant",
          content: [{ type: "text", text: "agent reply" }],
        },
      }),
      messageEvent("3", "from another conversation", {
        sender: "coordinator",
      }),
      messageEvent("4", "second request"),
    ]);
    render(<ChatMessageHistory conversationId="conv-1" onSelect={vi.fn()} />);

    await openHistory(user);

    const options = screen.getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining("second request"),
      expect.stringContaining("first request"),
    ]);
  });

  it("filters messages by the search query", async () => {
    const user = userEvent.setup();
    seedEvents([
      messageEvent("1", "Run the tests"),
      messageEvent("2", "Fix the header copy"),
    ]);
    render(<ChatMessageHistory conversationId="conv-1" onSelect={vi.fn()} />);

    await openHistory(user);
    await user.type(
      screen.getByRole("searchbox", {
        name: I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY_SEARCH,
      }),
      "tests",
    );

    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option")).toHaveTextContent("Run the tests");
  });

  it("hands the chosen message to the composer and closes without sending", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    seedEvents([messageEvent("1", "Run the tests")]);
    render(<ChatMessageHistory conversationId="conv-1" onSelect={onSelect} />);

    await openHistory(user);
    await user.click(screen.getByRole("option", { name: /Run the tests/ }));

    expect(onSelect).toHaveBeenCalledWith("Run the tests");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("selects with the keyboard from the search field", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    seedEvents([messageEvent("1", "older"), messageEvent("2", "newer")]);
    render(<ChatMessageHistory conversationId="conv-1" onSelect={onSelect} />);

    await openHistory(user);
    await user.keyboard("{ArrowDown}{Enter}");

    expect(onSelect).toHaveBeenCalledWith("older");
  });

  it("closes on Escape and returns focus to the button", async () => {
    const user = userEvent.setup();
    seedEvents([messageEvent("1", "Run the tests")]);
    render(<ChatMessageHistory conversationId="conv-1" onSelect={vi.fn()} />);

    await openHistory(user);
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY,
      }),
    ).toHaveFocus();
  });

  it("shows an empty state when there are no messages yet", async () => {
    const user = userEvent.setup();
    render(<ChatMessageHistory conversationId="conv-1" onSelect={vi.fn()} />);

    await openHistory(user);

    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(
      screen.getByText(I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY_EMPTY),
    ).toBeInTheDocument();
  });
});
