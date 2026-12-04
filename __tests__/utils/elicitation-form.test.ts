import { describe, expect, it } from "vitest";
import { parseElicitationForm, splitQuestion } from "#/utils/elicitation-form";

describe("splitQuestion", () => {
  it("puts the sentences before the final question into the context", () => {
    expect(
      splitQuestion(
        "Checked the extension. It asks «Allow access to https://x.test?», and nobody answers it. Did the request reach the UI?",
      ),
    ).toEqual({
      context:
        "Checked the extension. It asks «Allow access to https://x.test?», and nobody answers it.",
      question: "Did the request reach the UI?",
    });
  });

  it("keeps a question ending in a quoted question whole", () => {
    expect(
      splitQuestion(
        "Opened GitLab. Was there an «Allow remote debugging?» dialog?",
      ),
    ).toEqual({
      context: "Opened GitLab.",
      question: "Was there an «Allow remote debugging?» dialog?",
    });
  });

  it.each([
    "Which cache should we use?",
    "Approve the Definition of Done?\n1) Sync is idempotent.",
    "Please answer the following questions.",
  ])("leaves %j as it is", (text) => {
    expect(splitQuestion(text)).toEqual({ question: text });
  });
});

describe("parseElicitationForm", () => {
  const preview = (text: string) => ({
    _meta: { "_claude/askUserQuestionOption": { preview: text } },
  });

  it("keeps the preview Claude Code attaches to an option", () => {
    const [single, multi] = parseElicitationForm({
      properties: {
        question_0: {
          type: "string",
          oneOf: [
            {
              const: "Agree",
              title: "Agree",
              ...preview("[ ] Tests\n[ ] Docs"),
            },
            { const: "Change", title: "Change" },
          ],
        },
        question_1: {
          type: "array",
          items: { anyOf: [{ const: "A", title: "A", ...preview("A box") }] },
        },
      },
    });

    expect(single.kind === "single" && single.options).toEqual([
      { value: "Agree", label: "Agree", preview: "[ ] Tests\n[ ] Docs" },
      { value: "Change", label: "Change" },
    ]);
    expect(multi.kind === "multi" && multi.options[0].preview).toBe("A box");
  });
});
