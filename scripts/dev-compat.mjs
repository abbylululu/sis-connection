import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const cli = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const child = spawn(process.execPath, [cli, "dev", "--webpack", "--hostname", "127.0.0.1", ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, WATCHPACK_POLLING: "true" }, windowsHide: true });
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
child.on("exit", (code) => { process.exitCode = code ?? 0; });
