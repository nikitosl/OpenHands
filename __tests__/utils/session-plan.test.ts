import { describe, expect, it } from "vitest";
import type { OpenHandsEvent } from "#/types/agent-server/core";
import { getSessionPlan } from "#/utils/session-plan";

const planEvent = (id: string, content: string, status: string) =>
  ({
    id,
    timestamp: "2026-12-07T10:00:00",
    source: "agent",
    kind: "ACPPlanEvent",
    entries: [{ content, status, priority: "medium" }],
  }) as unknown as OpenHandsEvent;

describe("getSessionPlan", () => {
  it("uses the latest plan the agent sent", () => {
    const events = [
      planEvent("1", "Draft", "pending"),
      {
        id: "2",
        kind: "MessageEvent",
        source: "agent",
      } as unknown as OpenHandsEvent,
      planEvent("3", "Draft", "completed"),
    ];

    expect(getSessionPlan(events)).toEqual([
      { content: "Draft", status: "completed", priority: "medium" },
    ]);
  });

  it("is empty in a session without a plan", () => {
    expect(getSessionPlan([])).toEqual([]);
  });
});
