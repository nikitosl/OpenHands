import { describe, expect, it } from "vitest";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import {
  getConversationAttentionStatus,
  getGroupAttentionStatus,
} from "#/utils/conversation-attention-status";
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
    [ExecutionStatus.IDLE, "attention"],
    [ExecutionStatus.ERROR, "attention"],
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

  it("removes the unread marker after a finished session is read", () => {
    expect(
      getConversationAttentionStatus(
        conversation("conv-1", ExecutionStatus.FINISHED),
        { "conv-1": "2026-12-05T10:00:00.000Z" },
      ),
    ).toBeNull();
  });

  it("aggregates yellow before green before black before none", () => {
    const conversations = [
      conversation("working", ExecutionStatus.RUNNING),
      conversation("unread", ExecutionStatus.FINISHED),
      conversation("attention", ExecutionStatus.IDLE),
    ];

    expect(getGroupAttentionStatus(conversations, {})).toBe(
      "attention",
    );
    expect(
      getGroupAttentionStatus(conversations.slice(0, 2), {}),
    ).toBe("unread");
    expect(getGroupAttentionStatus(conversations.slice(0, 1), {})).toBe(
      "working",
    );
    expect(getGroupAttentionStatus([], {})).toBeNull();
  });
});
