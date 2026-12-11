import { describe, expect, it } from "vitest";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import { getConversationAttentionStatus } from "#/utils/conversation-attention-status";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";

const conversation = (
  id: string,
  executionStatus: ExecutionStatus | null,
): AppConversation =>
  ({
    id,
    execution_status: executionStatus,
    updated_at: "2026-12-05T10:00:00.000Z",
  }) as AppConversation;

describe("conversation attention status", () => {
  it.each([
    [ExecutionStatus.WAITING_FOR_CONFIRMATION, "attention"],
    [ExecutionStatus.ERROR, "attention"],
    [ExecutionStatus.STUCK, "attention"],
    // A new empty session and one the user stopped ask for nothing.
    [ExecutionStatus.IDLE, null],
    [ExecutionStatus.PAUSED, null],
    [ExecutionStatus.FINISHED, "unread"],
    [ExecutionStatus.RUNNING, "working"],
    [null, null],
  ] as const)("maps %s to %s", (executionStatus, expected) => {
    expect(
      getConversationAttentionStatus(
        conversation("conv-1", executionStatus),
        {},
      ),
    ).toBe(expected);
  });

  it("asks for attention while a running session waits for an answer", () => {
    expect(
      getConversationAttentionStatus(
        {
          ...conversation("conv-1", ExecutionStatus.RUNNING),
          waiting_for_answer: true,
        },
        {},
      ),
    ).toBe("attention");
  });

  it("removes the unread marker after a finished session is read", () => {
    expect(
      getConversationAttentionStatus(
        conversation("conv-1", ExecutionStatus.FINISHED),
        { "conv-1": "2026-12-05T10:00:00.000Z" },
      ),
    ).toBeNull();
  });

  it("shows a session the user marked unread as unread until it runs again", () => {
    const marked = { "conv-1": true } as const;

    expect(
      getConversationAttentionStatus(
        conversation("conv-1", ExecutionStatus.IDLE),
        { "conv-1": "2026-12-05T10:00:00.000Z" },
        marked,
      ),
    ).toBe("unread");
    expect(
      getConversationAttentionStatus(
        conversation("conv-1", ExecutionStatus.RUNNING),
        {},
        marked,
      ),
    ).toBe("working");
  });
});
