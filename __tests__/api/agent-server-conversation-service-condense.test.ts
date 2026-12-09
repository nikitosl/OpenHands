import { describe, expect, it, vi } from "vitest";
import { ConversationClient } from "@openhands/typescript-client/clients";
import { buildHttpBaseUrl } from "#/utils/websocket-url";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";

const { mockCondenseConversation } = vi.hoisted(() => ({
  mockCondenseConversation: vi.fn(),
}));

vi.mock("@openhands/typescript-client/clients", async () => {
  const actual = await vi.importActual<
    typeof import("@openhands/typescript-client/clients")
  >("@openhands/typescript-client/clients");
  return {
    ...actual,
    ConversationClient: vi.fn(function ConversationClientMock() {
      return { condenseConversation: mockCondenseConversation };
    }),
  };
});

describe("AgentServerConversationService.condenseConversation", () => {
  it("uses the local conversation runtime directly", async () => {
    const runtimeUrl = "http://localhost:54928/api/conversations/conv-1";
    mockCondenseConversation.mockResolvedValue(undefined);

    await AgentServerConversationService.condenseConversation(
      "conv-1",
      runtimeUrl,
      "sess-key",
    );

    expect(ConversationClient).toHaveBeenCalledWith(
      expect.objectContaining({
        host: buildHttpBaseUrl(runtimeUrl),
        apiKey: "sess-key",
      }),
    );
    expect(mockCondenseConversation).toHaveBeenCalledWith("conv-1");
  });
});
