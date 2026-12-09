import { describe, it, expect, vi, beforeEach } from "vitest";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import * as mutationUtils from "#/hooks/mutation/conversation-mutation-utils";
import * as agentTransfer from "#/utils/agent-transfer";
import {
  runAgentSwitch,
  useAgentSwitchStore,
} from "#/stores/agent-switch-store";

const USER_MESSAGES = [
  {
    id: "1",
    timestamp: "t1",
    source: "user",
    llm_message: { role: "user", content: [{ type: "text", text: "do it" }] },
  },
] as never;

describe("runAgentSwitch", () => {
  const createConversation = vi.fn();
  const navigate = vi.fn();
  let sendMessage: ReturnType<typeof vi.spyOn>;
  let pause: ReturnType<typeof vi.spyOn>;
  let wait: ReturnType<typeof vi.spyOn>;

  const run = () =>
    runAgentSwitch({
      conversationId: "old",
      sourceTitle: "Old task",
      fromAgent: "Codex",
      toAgent: "Claude Code",
      variables: { agentProfileId: "id-claude" },
      createConversation,
      navigate,
    });

  beforeEach(() => {
    vi.restoreAllMocks();
    createConversation
      .mockReset()
      .mockResolvedValue({ conversation_id: "new" });
    navigate.mockReset();
    useAgentSwitchStore.setState({ pending: null });
    vi.spyOn(agentTransfer, "loadAgentSessionSummary").mockResolvedValue(
      "## Files Modified from cli-continues",
    );
    vi.spyOn(agentTransfer, "loadUserMessages").mockResolvedValue(
      USER_MESSAGES,
    );
    wait = vi
      .spyOn(agentTransfer, "waitForHandoffReply")
      .mockResolvedValue("handoff at .agent/tasks/x/handoff.md");
    sendMessage = vi
      .spyOn(AgentServerConversationService, "sendMessage")
      .mockResolvedValue(undefined as never);
    pause = vi
      .spyOn(mutationUtils, "pauseConversation")
      .mockResolvedValue(undefined as never);
  });

  it("asks for a handoff, stops the old session, and starts the new one with it", async () => {
    await run();

    expect(sendMessage).toHaveBeenNthCalledWith(
      1,
      "old",
      expect.objectContaining({
        content: [
          expect.objectContaining({
            text: expect.stringContaining("handoff"),
          }),
        ],
      }),
    );
    expect(pause).toHaveBeenCalledWith("old");
    expect(createConversation).toHaveBeenCalledWith({
      agentProfileId: "id-claude",
    });
    const transfer = sendMessage.mock.calls[1];
    expect(transfer[0]).toBe("new");
    expect(JSON.stringify(transfer[1])).toContain(
      "handoff at .agent/tasks/x/handoff.md",
    );
    expect(JSON.stringify(transfer[1])).toContain("do it");
    expect(JSON.stringify(transfer[1])).toContain(
      "Files Modified from cli-continues",
    );
    expect(navigate).toHaveBeenCalledWith("/conversations/new");
    expect(useAgentSwitchStore.getState().pending).toBeNull();
  });

  it("shows the wait and lets the user skip it", async () => {
    wait.mockImplementation(
      (_id: string, _sentAt: string, { signal }: { signal: AbortSignal }) =>
        new Promise((resolve) => {
          if (signal.aborted) resolve(null);
          signal.addEventListener("abort", () => resolve(null));
        }),
    );

    const done = run();
    await vi.waitFor(() =>
      expect(useAgentSwitchStore.getState().pending).toMatchObject({
        conversationId: "old",
        fromAgent: "Codex",
        toAgent: "Claude Code",
      }),
    );
    useAgentSwitchStore.getState().pending!.skipWait();
    await done;

    expect(JSON.stringify(sendMessage.mock.calls[1][1])).toContain(
      "did not confirm",
    );
    expect(navigate).toHaveBeenCalledWith("/conversations/new");
  });

  it("cancel leaves the old session running and creates nothing", async () => {
    wait.mockImplementation(
      (_id: string, _sentAt: string, { signal }: { signal: AbortSignal }) =>
        new Promise((resolve) => {
          if (signal.aborted) resolve(null);
          signal.addEventListener("abort", () => resolve(null));
        }),
    );

    const done = run();
    await vi.waitFor(() =>
      expect(useAgentSwitchStore.getState().pending).not.toBeNull(),
    );
    useAgentSwitchStore.getState().pending!.cancel();
    await done;

    expect(pause).not.toHaveBeenCalled();
    expect(createConversation).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(useAgentSwitchStore.getState().pending).toBeNull();
  });

  it("keeps the old session when the new one cannot be created", async () => {
    createConversation.mockRejectedValue(new Error("boom"));

    await expect(run()).rejects.toThrow("boom");

    expect(pause).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(useAgentSwitchStore.getState().pending).toBeNull();
  });
});
