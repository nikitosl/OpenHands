#!/usr/bin/env node
import { spawnSync } from "node:child_process";

const result = spawnSync("npm", ["run", "typecheck:staged"], {
  stdio: "inherit",
});

if (result.error) {
  throw result.error;
}

if (result.signal) {
  console.error(`typecheck:staged terminated by signal ${result.signal}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
