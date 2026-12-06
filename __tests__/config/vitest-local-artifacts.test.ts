// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Vitest local artifact isolation", () => {
  it("excludes agent task mockups and browser specs from the product suite", () => {
    const config = readFileSync(
      resolve(process.cwd(), "vite.config.ts"),
      "utf8",
    );
    expect(config).toContain('".agent/**"');
  });
});
