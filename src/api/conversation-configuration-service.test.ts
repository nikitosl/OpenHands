import type { SecretObject } from "@openhands/typescript-client";
import {
  AgentServerClient,
  ConversationClient,
} from "@openhands/typescript-client/clients";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addConversationMcpServers,
  updateConversationSecrets,
} from "./conversation-configuration-service";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  close: vi.fn(),
  updateSecrets: vi.fn(),
}));

vi.mock("./agent-server-client-options", () => ({
  getAgentServerClientOptions: () => ({
    host: "http://localhost:3000",
    apiKey: "local-key",
  }),
}));

vi.mock("@openhands/typescript-client/clients", () => ({
  AgentServerClient: vi.fn(function AgentServerClient() {
    return { post: mocks.post, close: mocks.close };
  }),
  ConversationClient: vi.fn(function ConversationClient() {
    return { updateSecrets: mocks.updateSecrets };
  }),
}));

describe("conversation-configuration-service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.post.mockResolvedValue({ success: true });
    mocks.updateSecrets.mockResolvedValue({ success: true });
  });

  it("updates conversation secrets through the local typed client", async () => {
    const secret: SecretObject = {
      kind: "StaticSecret",
      value: "secret-value",
    };

    await updateConversationSecrets("conversation/1", {
      secrets: { MY_TOKEN: secret },
    });

    expect(ConversationClient).toHaveBeenCalledOnce();
    expect(mocks.updateSecrets).toHaveBeenCalledWith("conversation/1", {
      secrets: { MY_TOKEN: secret },
    });
  });

  it("posts conversation MCP servers directly to the local agent server", async () => {
    await addConversationMcpServers("conversation-1", {
      mcp_servers: {
        fetch: { transport: "stdio", command: "python3" },
      },
    });

    expect(AgentServerClient).toHaveBeenCalledOnce();
    expect(mocks.post).toHaveBeenCalledWith(
      "/api/conversations/conversation-1/mcp",
      {
        mcp_servers: {
          fetch: { transport: "stdio", command: "python3" },
        },
      },
    );
    expect(mocks.close).toHaveBeenCalledOnce();
  });
});
