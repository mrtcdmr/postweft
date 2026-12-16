import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../", import.meta.url));
function files(dir, suffix) {
  return readdirSync(join(cwd, dir)).filter(name => name.endsWith(suffix)).sort().map(name => join(dir, name));
}
function node(...args) {
  execFileSync(process.execPath, args, { cwd, stdio: "inherit" });
}

try {
  for (const dir of ["bin", "lib", "video", "scripts", "studio"]) {
    for (const file of files(dir, ".mjs")) node("--check", file);
  }
  node("--test", ...files("test", ".test.mjs"));
} catch (error) {
  if (!error.status) console.error(error.message);
  process.exitCode = error.status || 1;
}
