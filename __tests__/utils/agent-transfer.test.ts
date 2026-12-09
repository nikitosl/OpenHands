import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import EventService from "#/api/event-service/event-service.api";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import type { MessageEvent } from "#/types/agent-server/core";
import { AgentServerClient } from "@openhands/typescript-client/clients";
import {
  buildAgentTransferMessage,
  loadAgentSessionSummary,
  loadUserMessages,
  waitForHandoffReply,
} from "#/utils/agent-transfer";

const userMessage = (
  id: string,
  timestamp: string,
  content: MessageEvent["llm_message"]["content"],
): MessageEvent =>
  ({
    id,
    timestamp,
    source: "user",
    kind: "MessageEvent",
    llm_message: { role: "user", content },
    activated_skills: [],
    extended_content: [],
  }) as unknown as MessageEvent;

const agentMessage = (timestamp: string, text: string): MessageEvent =>
  ({
    ...userMessage("a", timestamp, [{ type: "text", text }]),
    source: "agent",
  }) as MessageEvent;

describe("buildAgentTransferMessage", () => {
  const messages = [
    userMessage("1", "2026-12-08T10:00:00Z", [
      {
        type: "text",
        text: "Fix the export, see https://jira.example/browse/REP-42",
      },
      { type: "image", image_urls: ["data:image/png;base64,AAA"] },
    ]),
    userMessage("2", "2026-12-08T10:05:00Z", [
      { type: "text", text: "Use the format from\n\nFiles: spec.xlsx" },
    ]),
  ];

  it("carries every user message verbatim, in order, with its images", () => {
    const result = buildAgentTransferMessage({
      sourceTitle: "Fix report export",
      fromAgent: "Codex",
      toAgent: "Claude Code",
      handoffReply: "Updated .agent/tasks/fix-export/handoff.md",
      userMessages: messages,
    });

    expect(result.role).toBe("user");
    const text =
      result.content[0].type === "text" ? result.content[0].text : "";
    expect(text).toContain('"Fix report export"');
    expect(text).toContain("Codex");
    expect(text).toContain("Claude Code");
    expect(text).toContain("Updated .agent/tasks/fix-export/handoff.md");
    const first = text.indexOf(
      "Fix the export, see https://jira.example/browse/REP-42",
    );
    const second = text.indexOf("Use the format from\n\nFiles: spec.xlsx");
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
    expect(text).toContain("image 1");
    expect(result.content[1]).toEqual({
      type: "image",
      image_urls: ["data:image/png;base64,AAA"],
    });
  });

  it("tells the new agent when the handoff was not refreshed", () => {
    const result = buildAgentTransferMessage({
      sourceTitle: "Task",
      fromAgent: "Codex",
      toAgent: "Claude Code",
      handoffReply: null,
      userMessages: [messages[1]],
    });

    const text =
      result.content[0].type === "text" ? result.content[0].text : "";
    expect(text).toContain("did not confirm");
    expect(text).toContain(".agent/tasks/");
    expect(result.content).toHaveLength(1);
  });
});

describe("buildAgentTransferMessage session summary", () => {
  const base = {
    sourceTitle: "Task",
    fromAgent: "OpenCode",
    toAgent: "Codex",
    handoffReply: null,
    userMessages: [],
  };
  const textOf = (message: ReturnType<typeof buildAgentTransferMessage>) =>
    message.content[0].type === "text" ? message.content[0].text : "";

  it("adds the previous session summary when there is one", () => {
    const text = textOf(
      buildAgentTransferMessage({
        ...base,
        sessionSummary: "## Files Modified\n- src/a.ts",
      }),
    );

    expect(text).toContain("## Previous session summary");
    expect(text).toContain("- src/a.ts");
  });

  it("caps a long summary and says it was cut", () => {
    const text = textOf(
      buildAgentTransferMessage({
        ...base,
        sessionSummary: "x".repeat(50_000),
      }),
    );

    expect(text.length).toBeLessThan(45_000);
    expect(text).toContain("summary truncated");
  });

  it("leaves the section out without a summary", () => {
    const text = textOf(
      buildAgentTransferMessage({ ...base, sessionSummary: null }),
    );

    expect(text).not.toContain("## Previous session summary");
  });
});

describe("loadAgentSessionSummary", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns the server's markdown", async () => {
    const get = vi
      .spyOn(AgentServerClient.prototype, "get")
      .mockResolvedValue({ markdown: "# Handoff" });

    await expect(loadAgentSessionSummary("conv-1")).resolves.toBe("# Handoff");
    expect(get.mock.calls[0][0]).toBe(
      "/api/conversations/conv-1/agent_handoff",
    );
  });

  it("returns null when the server has no summary", async () => {
    vi.spyOn(AgentServerClient.prototype, "get").mockRejectedValue(
      Object.assign(new Error("Not Implemented"), { status: 501 }),
    );

    await expect(loadAgentSessionSummary("conv-1")).resolves.toBeNull();
  });
});

describe("loadUserMessages", () => {
  it("reads every page of user messages, oldest first", async () => {
    const search = vi
      .spyOn(EventService, "searchEvents")
      .mockResolvedValueOnce({
        items: [userMessage("1", "t1", [{ type: "text", text: "one" }])],
        next_page_id: "p2",
      })
      .mockResolvedValueOnce({
        items: [userMessage("2", "t2", [{ type: "text", text: "two" }])],
        next_page_id: null,
      });

    const result = await loadUserMessages("conv-1");

    expect(result.map((event) => event.id)).toEqual(["1", "2"]);
    expect(search).toHaveBeenLastCalledWith(
      "conv-1",
      null,
      null,
      expect.objectContaining({
        kind: "MessageEvent",
        source: "user",
        sortOrder: "TIMESTAMP",
        pageId: "p2",
      }),
    );
    search.mockRestore();
  });
});

describe("waitForHandoffReply", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const mockStatus = (...statuses: string[]) => {
    const spy = vi.spyOn(
      AgentServerConversationService,
      "getRuntimeConversation",
    );
    statuses.forEach((status) =>
      spy.mockResolvedValueOnce({ status } as never),
    );
    spy.mockResolvedValue({ status: statuses.at(-1) } as never);
    return spy;
  };

  it("returns the agent's reply once it has stopped working", async () => {
    vi.spyOn(EventService, "searchEvents").mockResolvedValue({
      items: [agentMessage("2026-12-08T10:10:00Z", "Handoff updated")],
    });
    mockStatus("running", "finished");

    const promise = waitForHandoffReply("conv-1", "2026-12-08T10:09:00Z", {
      signal: new AbortController().signal,
      pollMs: 1000,
      timeoutMs: 60_000,
    });
    await vi.advanceTimersByTimeAsync(3000);

    await expect(promise).resolves.toBe("Handoff updated");
  });

  it("gives up with no reply after the timeout", async () => {
    vi.spyOn(EventService, "searchEvents").mockResolvedValue({ items: [] });
    mockStatus("running");

    const promise = waitForHandoffReply("conv-1", "2026-12-08T10:09:00Z", {
      signal: new AbortController().signal,
      pollMs: 1000,
      timeoutMs: 5000,
    });
    await vi.advanceTimersByTimeAsync(6000);

    await expect(promise).resolves.toBeNull();
  });

  it("stops waiting as soon as it is aborted", async () => {
    vi.spyOn(EventService, "searchEvents").mockResolvedValue({ items: [] });
    mockStatus("running");
    const controller = new AbortController();

    const promise = waitForHandoffReply("conv-1", "2026-12-08T10:09:00Z", {
      signal: controller.signal,
      pollMs: 1000,
      timeoutMs: 60_000,
    });
    await vi.advanceTimersByTimeAsync(1000);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);

    await expect(promise).resolves.toBeNull();
  });
});
