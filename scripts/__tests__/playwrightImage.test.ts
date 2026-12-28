import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

describe("Playwright visual container version", () => {
  it("matches the resolved @playwright/test version in pnpm-lock.yaml", () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const lock = fs.readFileSync(path.join(root, "pnpm-lock.yaml"), "utf8");
    const workflow = fs.readFileSync(path.join(root, ".github/workflows/visual.yml"), "utf8");

    const lockMatch = lock.match(/'@playwright\/test':\s*\n\s+specifier:[^\n]+\n\s+version:\s*([^\s]+)/);
    const imageMatch = workflow.match(/mcr\.microsoft\.com\/playwright:v([^-]+)-jammy/);

    expect(lockMatch).not.toBeNull();
    expect(imageMatch).not.toBeNull();
    expect(imageMatch?.[1]).toBe(lockMatch?.[1]);
  });
});
