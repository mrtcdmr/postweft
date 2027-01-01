// Dependency-free PostWeft MCP server (JSON-RPC 2.0 over stdio).
// Exposes queue inspection, quick-edit, multi-take scanning/planning, highlight finding,
// NLE timeline export (FCPXML/OTIO), and review status. Never publishes directly.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { readQueue } from "./queue.mjs";
import { quickEdit } from "./quick-edit.mjs";
import { buildEdl, scanTakes } from "./takes.mjs";
import { extractHighlights } from "./highlights.mjs";
import { exportFcpxml, exportOtio } from "./nle-export.mjs";
import { films, formatCutSpec, inOrder } from "./review.mjs";
import { pickCover } from "./cover-picker.mjs";
import { repurposeContent } from "./repurpose.mjs";

export const MCP_TOOLS = [
  {
    name: "list_queue",
    description: "List posts in the PostWeft queue. Optionally filter by status or platform.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", description: "Optional status filter (pending, prepared, published, failed, cancelled)" },
        platform: { type: "string", description: "Optional platform filter (instagram, threads, facebook, youtube, tiktok, x, bluesky, linkedin)" },
      },
    },
  },
  {
    name: "quick_edit",
    description: "Single-pass local FFmpeg editor for camera/speaker recordings (cut pauses/fillers, pick sentences, reframe with optional auto face-tracking, burn captions, normalize loudness).",
    inputSchema: {
      type: "object",
      required: ["input"],
      properties: {
        input: { type: "string", description: "Path to local input video file" },
        out: { type: "string", description: "Output MP4 path" },
        transcript: { type: "string", description: "Optional word-timed JSON or SRT transcript path" },
        lang: { type: "string", description: "Language code for filler detection (e.g. tr, en)" },
        sentencesOnly: { type: "boolean", description: "List numbered sentences without rendering" },
        keep: { type: "string", description: "Comma-separated sentence numbers to keep (e.g. 1,3,4)" },
        cut: { type: "string", description: "Comma-separated ranges to remove (e.g. 1.2-2.5,8-10)" },
        noPauses: { type: "boolean" },
        noFillers: { type: "boolean" },
        for: { type: "string", description: "Platform preset: reels, tiktok, shorts, youtube, x, feed" },
        aspect: { type: "string", description: "Target aspect ratio: 9:16, 16:9, 1:1, 4:5" },
        focus: { type: "string", description: "Framing focus: center, auto, left, right, top, bottom, or x,y" },
        captions: { type: "string", description: "'auto' or path to .srt/.ass/.json" },
        broll: { type: "array", items: { type: "string" }, description: "B-roll overlays like ['demo.mp4@4-8']" },
        lut: { type: "string", description: "Optional path to a .cube / .3dl color LUT file" },
        title: { type: "string" },
        clean: { type: "boolean" },
      },
    },
  },
  {
    name: "scan_takes",
    description: "Scan a folder of camera takes and group repeated sentences across takes so the best reading per line can be picked.",
    inputSchema: {
      type: "object",
      required: ["directory"],
      properties: {
        directory: { type: "string", description: "Folder containing take videos and sibling transcripts" },
        lang: { type: "string", description: "Language code (default: en)" },
      },
    },
  },
  {
    name: "plan_takes",
    description: "Create an EDL JSON from selected takes (e.g. take1:1,take2:2) and optionally save it to disk.",
    inputSchema: {
      type: "object",
      required: ["directory", "picks"],
      properties: {
        directory: { type: "string" },
        picks: { type: "string", description: "Comma-separated picks like take1:1,take2:2 or take1@0:02-0:06" },
        lang: { type: "string" },
        noFillers: { type: "boolean" },
        out: { type: "string", description: "Optional path to write the EDL JSON" },
      },
    },
  },
  {
    name: "find_highlights",
    description: "Find the top N self-contained, hook-strong short clips from a long video's transcript, and optionally render them.",
    inputSchema: {
      type: "object",
      required: ["transcript"],
      properties: {
        video: { type: "string", description: "Optional video path (required if render is true)" },
        transcript: { type: "string", description: "Path to word-timed JSON or SRT transcript" },
        lang: { type: "string" },
        count: { type: "number" },
        minSeconds: { type: "number" },
        maxSeconds: { type: "number" },
        render: { type: "boolean" },
        outDir: { type: "string" },
      },
    },
  },
  {
    name: "export_timeline",
    description: "Export a PostWeft EDL JSON to FCPXML 1.10 (DaVinci Resolve / Final Cut / Premiere) or OpenTimelineIO (.otio).",
    inputSchema: {
      type: "object",
      required: ["edlPath", "format"],
      properties: {
        edlPath: { type: "string", description: "Path to EDL JSON file" },
        format: { type: "string", enum: ["fcpxml", "otio"] },
        out: { type: "string", description: "Optional output file path" },
        name: { type: "string", description: "Timeline name" },
        fps: { type: "number", description: "Timeline frame rate (default: 30)" },
      },
    },
  },
  {
    name: "review_status",
    description: "Read open review notes and saved word-strike cuts for a PostWeft review name.",
    inputSchema: {
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string", description: "Review name used with bin/review.mjs" },
      },
    },
  },
  {
    name: "pick_cover",
    description: "Pick the sharpest, cleanest cover frame from a local video and write a candidate contact sheet.",
    inputSchema: {
      type: "object",
      required: ["video"],
      properties: {
        video: { type: "string", description: "Path to local video file" },
        out: { type: "string", description: "Optional output cover JPG path" },
        top: { type: "number", description: "Number of candidates to score (default: 3)" },
      },
    },
  },
  {
    name: "repurpose_content",
    description: "Turn a transcript (.json/.srt) or article (.md/.txt) into Threads/Bluesky/X threads, LinkedIn post, Instagram carousel slides, and YouTube chapters.",
    inputSchema: {
      type: "object",
      required: ["input"],
      properties: {
        input: { type: "string", description: "Path to transcript or article file" },
        lang: { type: "string", description: "Language code (e.g. tr, en)" },
        title: { type: "string" },
        outDir: { type: "string", description: "Optional directory to write per-platform draft files" },
      },
    },
  },
];

export async function callMcpTool(name, args = {}) {
  if (name === "list_queue") {
    let items = readQueue();
    if (args.status) items = items.filter((i) => (i.status || "pending") === args.status);
    if (args.platform) items = items.filter((i) => i.platform === args.platform);
    return items.map((i) => ({
      id: i._file,
      platform: i.platform,
      kind: i.kind,
      at: i.at,
      status: i.status || "pending",
      caption: (i.caption || "").slice(0, 140),
      link: i.link || null,
    }));
  }
  if (name === "quick_edit") {
    return quickEdit(args);
  }
  if (name === "scan_takes") {
    return scanTakes(args.directory, { lang: args.lang || "en" });
  }
  if (name === "plan_takes") {
    const scan = scanTakes(args.directory, { lang: args.lang || "en" });
    const edl = buildEdl(scan, args.picks, { noFillers: Boolean(args.noFillers) });
    if (args.out) writeFileSync(resolve(args.out), JSON.stringify(edl, null, 2) + "\n", "utf8");
    return edl;
  }
  if (name === "find_highlights") {
    return extractHighlights(args);
  }
  if (name === "export_timeline") {
    const edl = JSON.parse(readFileSync(resolve(args.edlPath), "utf8"));
    const fmt = String(args.format || "fcpxml").toLowerCase();
    const content =
      fmt === "otio"
        ? exportOtio(edl, { name: args.name || "PostWeft Edit", fps: args.fps || 30 })
        : exportFcpxml(edl, { name: args.name || "PostWeft Edit", fps: args.fps || 30 });
    if (args.out) {
      writeFileSync(resolve(args.out), content, "utf8");
      return { format: fmt, output: resolve(args.out) };
    }
    return { format: fmt, content };
  }
  if (name === "review_status") {
    return films(args.name).map((f) => ({
      film: f.film,
      title: f.title,
      cuts: f.cuts || [],
      cutSpec: formatCutSpec(f.cuts),
      notes: inOrder(f.notes || []),
    }));
  }
  if (name === "pick_cover") {
    return pickCover(args);
  }
  if (name === "repurpose_content") {
    return repurposeContent(args);
  }
  throw new Error(`Unknown tool: ${name}`);
}

export async function handleJsonRpc(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC request" } };
  }
  const { id, method, params } = msg;
  if (method === "notifications/initialized") return null;
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: params?.protocolVersion || "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "postweft", version: "0.2.0" },
      },
    };
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
  }
  if (method === "tools/call") {
    try {
      const data = await callMcpTool(params?.name, params?.arguments || {});
      return {
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] },
      };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: { isError: true, content: [{ type: "text", text: err.message }] },
      };
    }
  }
  if (id === undefined) return null;
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}
