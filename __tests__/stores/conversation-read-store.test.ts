import { beforeEach, describe, expect, it } from "vitest";
import { useConversationReadStore } from "#/stores/conversation-read-store";

describe("conversation read store", () => {
  beforeEach(() =>
    useConversationReadStore.setState({ seenUpdates: {}, markedUnread: {} }),
  );

  it("records the exact conversation update that the user opened", () => {
    useConversationReadStore
      .getState()
      .markRead("conv-1", "2026-12-05T10:00:00.000Z");

    expect(useConversationReadStore.getState().seenUpdates).toEqual({
      "conv-1": "2026-12-05T10:00:00.000Z",
    });
  });

  it("marks a session unread and back", () => {
    const { setMarkedUnread } = useConversationReadStore.getState();

    setMarkedUnread("conv-1", true);
    expect(useConversationReadStore.getState().markedUnread).toEqual({
      "conv-1": true,
    });

    setMarkedUnread("conv-1", false);
    expect(useConversationReadStore.getState().markedUnread).toEqual({});
  });
});
