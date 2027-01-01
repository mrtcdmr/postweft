// Export PostWeft EDLs (from takes.mjs or quick-edit) to standard NLE timelines:
//   - FCPXML 1.10 (.fcpxml) for DaVinci Resolve, Final Cut Pro, and Premiere Pro
//   - OpenTimelineIO (.otio) for DaVinci Resolve, Kdenlive, and modern NLE pipelines
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function xmlEsc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
}

function rational(seconds, fps = 30) {
  const frames = Math.max(0, Math.round(Number(seconds) * fps));
  return `${frames}/${fps}s`;
}

export function exportFcpxml(edl, { name = "PostWeft Edit", fps = 30, width = 1080, height = 1920 } = {}) {
  const clips = edl?.clips || [];
  if (!clips.length) throw new Error("EDL has no clips to export.");

  const assetIdByFile = new Map();
  const assets = [];
  for (const c of clips) {
    const abs = resolve(c.file);
    if (!assetIdByFile.has(abs)) {
      const id = `r${assets.length + 2}`;
      assetIdByFile.set(abs, id);
      const maxEnd = Math.max(
        ...clips.filter((x) => resolve(x.file) === abs).map((x) => Number(x.end) || 0),
        1
      );
      assets.push({ id, file: abs, name: basename(abs), duration: maxEnd + 1 });
    }
  }

  let offset = 0;
  const spineItems = clips.map((c, idx) => {
    const abs = resolve(c.file);
    const ref = assetIdByFile.get(abs);
    const start = Number(c.start) || 0;
    const dur = Math.max(0.04, (Number(c.end) || 0) - start);
    const line = `            <asset-clip name="${xmlEsc(c.ref || c.take || `clip-${idx + 1}`)}" ref="${ref}" offset="${rational(offset, fps)}" start="${rational(start, fps)}" duration="${rational(dur, fps)}" tcFormat="NDF"/>`;
    offset += dur;
    return line;
  });

  const assetXml = assets
    .map(
      (a) =>
        `    <asset id="${a.id}" name="${xmlEsc(a.name)}" src="${xmlEsc(pathToFileURL(a.file).href)}" start="0/${fps}s" duration="${rational(a.duration, fps)}" hasVideo="1" hasAudio="1" format="r1"/>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
    <format id="r1" name="FFVideoFormat${height}p${fps}" frameDuration="1/${fps}s" width="${width}" height="${height}"/>
${assetXml}
  </resources>
  <library>
    <event name="${xmlEsc(name)}">
      <project name="${xmlEsc(name)}">
        <sequence format="r1" duration="${rational(offset, fps)}" tcStart="0/${fps}s" tcFormat="NDF">
          <spine>
${spineItems.join("\n")}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`;
}

export function exportOtio(edl, { name = "PostWeft Edit", fps = 30 } = {}) {
  const clips = edl?.clips || [];
  if (!clips.length) throw new Error("EDL has no clips to export.");

  const children = clips.map((c, idx) => {
    const abs = resolve(c.file);
    const start = Number(c.start) || 0;
    const dur = Math.max(0.04, (Number(c.end) || 0) - start);
    return {
      OTIO_SCHEMA: "Clip.2",
      name: c.ref || c.take || `clip-${idx + 1}`,
      media_reference: {
        OTIO_SCHEMA: "ExternalReference.1",
        target_url: pathToFileURL(abs).href,
        name: basename(abs),
      },
      source_range: {
        OTIO_SCHEMA: "TimeRange.1",
        start_time: { OTIO_SCHEMA: "RationalTime.1", value: Math.round(start * fps), rate: fps },
        duration: { OTIO_SCHEMA: "RationalTime.1", value: Math.max(1, Math.round(dur * fps)), rate: fps },
      },
      metadata: c.text ? { postweft: { text: c.text } } : {},
    };
  });

  return JSON.stringify(
    {
      OTIO_SCHEMA: "Timeline.1",
      name,
      global_start_time: { OTIO_SCHEMA: "RationalTime.1", value: 0, rate: fps },
      tracks: {
        OTIO_SCHEMA: "Stack.1",
        name: "tracks",
        children: [
          { OTIO_SCHEMA: "Track.1", name: "Video 1", kind: "Video", children },
          { OTIO_SCHEMA: "Track.1", name: "Audio 1", kind: "Audio", children },
        ],
      },
    },
    null,
    2
  ) + "\n";
}
