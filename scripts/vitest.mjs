// Starts Vitest from the folder's real name. VS Code on Windows can open it as "c:\..." instead of "C:\...",
// and Vitest then loads itself twice and fails with "Cannot read properties of undefined (reading 'config')".
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";

const cwd = realpathSync.native(".");
const { status } = spawnSync(process.execPath, [path.join(cwd, "node_modules/vitest/vitest.mjs"), ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(status ?? 1);
