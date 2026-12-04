import type {
  ACPElicitationOption,
  ACPElicitationSchema,
  ACPElicitationValue,
} from "#/types/agent-server/core/events/acp-elicitation-event";

export interface ElicitationOption {
  value: string;
  label: string;
  description?: string;
  /** Claude Code's option preview: a mockup, code or a document to read. */
  preview?: string;
}

/**
 * A field of an ACP form elicitation, in the server's order: pick one
 * option, pick several, or type an answer (Claude Code's "Other", Codex's
 * note). Other property types are typed in as text.
 */
export type ElicitationField = {
  name: string;
  title?: string;
  description?: string;
  required: boolean;
} & (
  { kind: "single" | "multi"; options: ElicitationOption[] } | { kind: "text" }
);

const previewOf = (option: ACPElicitationOption) => {
  const preview = (
    option._meta?.["_claude/askUserQuestionOption"] as
      { preview?: unknown } | undefined
  )?.preview;
  return typeof preview === "string" && preview.trim() ? preview : undefined;
};

const toOptions = (options: ACPElicitationOption[]): ElicitationOption[] =>
  options.map((option) => ({
    value: option.const,
    label: option.title || option.const,
    description: option.description,
    preview: previewOf(option),
  }));

export function parseElicitationForm(
  schema: ACPElicitationSchema,
): ElicitationField[] {
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties ?? {}).map(([name, property]) => {
    // Codex puts the question in `title` and a short header in
    // `description`; Claude Code does the opposite.
    const codex = !!(property._meta as { codex?: unknown } | undefined)?.codex;
    const base = {
      name,
      title: codex ? property.description : property.title,
      description: codex ? property.title : property.description,
      required: required.has(name),
    };
    if (property.type === "string" && property.oneOf?.length) {
      return { ...base, kind: "single", options: toOptions(property.oneOf) };
    }
    if (property.type === "array" && property.items?.anyOf?.length) {
      return {
        ...base,
        kind: "multi",
        options: toOptions(property.items.anyOf),
      };
    }
    return { ...base, kind: "text" };
  });
}

/**
 * A question text ending in a question, split into the sentences before it
 * (context, shown as plain text) and the question itself. Text that does not
 * end in a question, or is one sentence, is all question.
 */
export function splitQuestion(text: string): {
  context?: string;
  question: string;
} {
  const trimmed = text.trim();
  if (!/\?["»”')]*$/.test(trimmed)) return { question: text };
  const ends = [...trimmed.matchAll(/[.!?…]["»”')]*\s+(?=\p{Lu})/gu)];
  const last = ends.at(-1);
  if (!last) return { question: text };
  const cut = last.index + last[0].length;
  return {
    context: trimmed.slice(0, cut).trim(),
    question: trimmed.slice(cut),
  };
}

/** The answer as one line: each field's value, a multi-select comma-joined. */
export function formatElicitationAnswer(
  fields: ElicitationField[],
  content: Record<string, ACPElicitationValue>,
): string {
  return fields
    .map((field) => content[field.name])
    .filter((value) => value !== undefined && value !== "")
    .map((value) => (Array.isArray(value) ? value.join(", ") : String(value)))
    .join(" · ");
}
