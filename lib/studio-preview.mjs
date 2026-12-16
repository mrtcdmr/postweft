import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readSmall } from "./studio-files.mjs";

const videoLib = fileURLToPath(new URL("../video/lib/", import.meta.url));

export const scriptJSON = value => JSON.stringify(value).replaceAll("<", "\\u003c");

export async function previewDocument(dir, kind, settings, channel) {
  const [html, helpers, css] = await Promise.all([
    readSmall(dir, join(dir, "video.html")),
    readFile(join(videoLib, "common.js"), "utf8"),
    readFile(join(videoLib, "common.css"), "utf8"),
  ]);
  const data = kind === "starter" ? {
    DATA: settings.data, DURATION: settings.timing.duration, STARTS: settings.timing.starts, END: settings.timing.end, STAMPS: [1.2],
  } : {
    DATA: settings.data, TIPS: settings.data.tips, CLOSING: settings.closing,
    SLIDES: 1 + settings.data.tips.length + Number(settings.closing),
  };
  const bridge = `
    window.postweftStudioTimeline = ${scriptJSON(data)};
    const studioChannel = ${scriptJSON(channel)};
    addEventListener("message", async (event) => {
      if (event.source !== parent || event.data?.channel !== studioChannel || !Number.isFinite(event.data.frame)) return;
      await window.ready;
      window.render(event.data.frame);
    });
    addEventListener("load", async () => {
      try {
        await window.ready;
        window.render(${kind === "starter" ? 0.6 : 0});
        parent.postMessage({ channel: studioChannel, ready: true }, "*");
      } catch {
        parent.postMessage({ channel: studioChannel, ready: false }, "*");
      }
    });
  `;
  // Only inline the shared assets for transport into the sandbox. The template retains its own renderer.
  return html
    .replace("<head>", '<head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:">')
    .replace('<link rel="stylesheet" href="/_lib/common.css">', () => `<style>${css}</style>`)
    .replace('<script src="/_lib/common.js"></script>', () => `<script>${helpers}\n${bridge}</script>`);
}
