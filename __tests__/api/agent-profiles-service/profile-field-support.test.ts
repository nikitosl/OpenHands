import { describe, expect, it } from "vitest";
import {
  agentProfileSupportsInstructions,
  agentProfileSupportsRouter,
  agentProfileSupportsSecretRefs,
  agentProfileSupportsSkills,
  agentProfileSupportsTools,
} from "#/api/agent-profiles-service/profile-field-support";

describe.each([
  ["agentProfileSupportsSecretRefs", agentProfileSupportsSecretRefs],
  ["agentProfileSupportsInstructions", agentProfileSupportsInstructions],
  ["agentProfileSupportsTools", agentProfileSupportsTools],
  ["agentProfileSupportsSkills", agentProfileSupportsSkills],
  ["agentProfileSupportsRouter", agentProfileSupportsRouter],
])("%s", (_name, supports) => {
  it("is offered on the local backend", () => {
    expect(supports()).toBe(true);
  });
});
