import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export function browserOpener({ platform = process.platform, env = process.env, execute = run } = {}) {
  if (env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY) return null;
  let command, args;
  if (platform === "darwin") [command, args] = ["/usr/bin/open", []];
  if (platform === "win32") [command, args] = ["rundll32.exe", ["url.dll,FileProtocolHandler"]];
  if (platform === "linux" && (env.DISPLAY || env.WAYLAND_DISPLAY)) [command, args] = ["xdg-open", []];
  if (!command) return null;

  return async url => {
    if (!/^http:\/\/127\.0\.0\.1:[0-9]+\/#session=[A-Za-z0-9_-]+$/.test(url)) return false;
    try {
      await execute(command, [...args, url], { timeout: 5000, windowsHide: true });
      return true;
    } catch {
      return false;
    }
  };
}

export function browserFallback(start, open) {
  let attempt, server, closed = false;

  function stop() {
    server?.close();
    server?.closeAllConnections?.();
    server = undefined;
  }

  return {
    async open() {
      if (closed || !open) return false;
      attempt ??= (async () => {
        try {
          const browser = await start();
          server = browser.server;
          if (!closed && await open(browser.url) && !closed) return true;
        } catch {
          // Browser startup or launch failed. Use the chat preview.
        }
        stop();
        return false;
      })();
      return await attempt;
    },
    close() {
      closed = true;
      stop();
    },
  };
}
