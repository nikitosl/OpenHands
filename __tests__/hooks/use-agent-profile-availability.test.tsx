import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAgentProfileAvailability } from "#/hooks/use-agent-profile-availability";

describe("useAgentProfileAvailability", () => {
  it("keeps agent profiles available on the local agent server", () => {
    const { result } = renderHook(useAgentProfileAvailability);
    expect(result.current).toBe(true);
  });
});
