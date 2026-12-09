import { expect, it } from "vitest";
import routes from "../../src/routes";

it("keeps the ordinary chat routes and removes the project workspace", () => {
  const paths = routes[0].children?.map((entry) => entry.path);
  expect(paths).toContain("conversations/:conversationId");
  expect(paths).not.toContain("projects");
  expect(paths).not.toContain("projects/:projectId");
});
