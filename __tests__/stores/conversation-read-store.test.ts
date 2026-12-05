import { beforeEach, describe, expect, it } from "vitest";
import { useConversationReadStore } from "#/stores/conversation-read-store";

describe("conversation read store", () => {
  beforeEach(() => useConversationReadStore.setState({ seenUpdates: {} }));

  it("records the exact conversation update that the user opened", () => {
    useConversationReadStore
      .getState()
      .markRead("conv-1", "2026-12-05T10:00:00.000Z");

    expect(useConversationReadStore.getState().seenUpdates).toEqual({
      "conv-1": "2026-12-05T10:00:00.000Z",
    });
  });
});
