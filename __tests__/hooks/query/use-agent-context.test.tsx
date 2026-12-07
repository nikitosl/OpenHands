import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useGlobalInstructions } from "#/hooks/query/use-global-instructions";
import { useMcpGateway } from "#/hooks/query/use-mcp-gateway";
import { buildMcpGatewayReconnectCommand } from "#/utils/mcp-gateway";

const useActiveBackendMock = vi.fn();
vi.mock("#/contexts/active-backend-context", () => ({
  useActiveBackend: () => useActiveBackendMock(),
}));

const useActiveConversationMock = vi.fn();
vi.mock("#/hooks/query/use-active-conversation", () => ({
  useActiveConversation: () => useActiveConversationMock(),
}));

const runCommandMock = vi.fn();
vi.mock("#/hooks/use-bash-command-runner", () => ({
  useBashCommandRunner: () => runCommandMock,
}));

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const backend = (kind: "local" | "cloud") => ({ backend: { kind } });

const conversation = (acpServer: string | null) => ({
  data: {
    id: "conv-1",
    acp_server: acpServer,
    workspace: { working_dir: "/workspace/project" },
  },
});

beforeEach(() => {
  runCommandMock.mockReset();
  useActiveBackendMock.mockReturnValue(backend("local"));
});

describe("useGlobalInstructions", () => {
  it("reads the session agent's global rules file", async () => {
    useActiveConversationMock.mockReturnValue(conversation("claude-code"));
    runCommandMock.mockResolvedValue({
      exit_code: 0,
      stdout: "# Rules",
      stderr: "",
    });

    const { result } = renderHook(() => useGlobalInstructions(), { wrapper });

    await waitFor(() => expect(result.current.text).toBe("# Rules"));
    expect(result.current.path).toBe("~/.claude/CLAUDE.md");
    expect(runCommandMock).toHaveBeenCalledWith(
      'cat "$HOME/.claude/CLAUDE.md"',
      "/workspace/project",
      10,
    );
  });

  it("reports a missing file as no text", async () => {
    useActiveConversationMock.mockReturnValue(conversation("codex"));
    runCommandMock.mockResolvedValue({
      exit_code: 1,
      stdout: "",
      stderr: "No such file",
    });

    const { result } = renderHook(() => useGlobalInstructions(), { wrapper });

    await waitFor(() => expect(runCommandMock).toHaveBeenCalled());
    expect(result.current).toEqual({ path: "~/.codex/AGENTS.md", text: null });
  });

  it("runs nothing for agents without a global rules file", () => {
    useActiveConversationMock.mockReturnValue(conversation(null));

    const { result } = renderHook(() => useGlobalInstructions(), { wrapper });

    expect(result.current).toEqual({ path: null, text: null });
    expect(runCommandMock).not.toHaveBeenCalled();
  });
});

describe("useMcpGateway", () => {
  it("lists servers and starts a reconnect for one of them", async () => {
    useActiveConversationMock.mockReturnValue(conversation("claude-code"));
    runCommandMock.mockResolvedValue({
      exit_code: 0,
      stdout: '{"name":"webwiki","status":"login_required"}\n',
      stderr: "",
    });

    const { result } = renderHook(() => useMcpGateway(), { wrapper });

    await waitFor(() =>
      expect(result.current.servers).toEqual([
        { name: "webwiki", status: "login_required" },
      ]),
    );
    await act(() => result.current.reconnect("webwiki"));

    expect(result.current.reconnecting).toBe("webwiki");
    expect(runCommandMock).toHaveBeenCalledWith(
      buildMcpGatewayReconnectCommand("webwiki"),
      "/workspace/project",
      30,
    );
  });

  it("stays idle on cloud backends", () => {
    useActiveBackendMock.mockReturnValue(backend("cloud"));
    useActiveConversationMock.mockReturnValue(conversation("claude-code"));

    const { result } = renderHook(() => useMcpGateway(), { wrapper });

    expect(result.current.servers).toEqual([]);
    expect(runCommandMock).not.toHaveBeenCalled();
  });
});
