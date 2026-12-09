import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useActiveAgentProfile } from "#/hooks/use-active-agent-profile";
import { useLlmConfigured } from "#/hooks/use-llm-configured";

vi.mock("#/hooks/use-active-agent-profile");
it.each([true, false])(
  "requires a stored ACP profile (present: %s)",
  (present) => {
    vi.mocked(useActiveAgentProfile).mockReturnValue({
      activeProfile: present
        ? {
            id: "1",
            name: "codex",
            agent_kind: "acp",
            revision: 1,
            llm_profile_ref: null,
            mcp_server_refs: [],
          }
        : null,
      agentKind: "acp",
      isLoading: false,
      isError: false,
    });
    expect(renderHook(useLlmConfigured).result.current.isConfigured).toBe(
      present,
    );
  },
);
