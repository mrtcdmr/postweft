const $ = id => document.getElementById(id);
const names = { instagram: "Instagram", threads: "Threads", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok", x: "X" };
const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text, ...props });
const design = $("design");
const viewport = $("viewport");
const frame = viewport.querySelector("iframe");
const review = $("review");
const quoteBox = $("quote");
let state, call, working, previewTimer, channel, frameReady, position, animation;
let settings, staged, quote, previewDeadline, dirty = false;
let pending, polling, pollTimer;
let reviewLoads = 0;
const objectURLs = new Map();

function message(text, error = false) {
  $("connection").textContent = text;
  $("connection").dataset.error = error;
}

async function connect() {
  if (window.postweftStudioConnect) return window.postweftStudioConnect();
  const token = new URLSearchParams(location.hash.slice(1)).get("session");
  if (!token) throw new Error("Open the private URL printed by Studio.");
  return async (action, input) => {
    const response = await fetch("/api", { method: "POST", headers: { "Content-Type": "application/json", "X-Studio-Token": token },
      body: JSON.stringify({ action, input }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  };
}

function rpc(action, input = {}) {
  return call(action, { version: state?.version, ...input });
}

function lock(active) {
  working = active;
  for (const panel of [design, $("schedule"), $("generation")]) {
    for (const input of panel.querySelectorAll("input,select,textarea,button")) input.disabled = active;
  }
  const blocked = active || Boolean(pending || state.workspaceError);
  const unavailable = blocked || dirty;
  design.querySelector('[type="submit"]').disabled = blocked;
  $("render").disabled = unavailable;
  $("generation").querySelector("button").disabled = unavailable;
  $("reload").disabled = active || Boolean(pending?.workspaceError);
  updatePlatform();
  review.querySelector("button")?.toggleAttribute("disabled", unavailable || !staged?.ready);
  quoteBox.querySelector("button")?.toggleAttribute("disabled", unavailable || !quote);
}

async function operation(label, fn) {
  if (working) return;
  const version = state.version;
  lock(true);
  try {
    await polling;
    if (pending || state.workspaceError) return;
    if (version !== state.version) return message("Project updated. Try the action again.", true);
    message(label);
    await fn();
  } catch (error) {
    message(error.message, true);
    await refresh();
  } finally {
    lock(false);
  }
}

function updateNotice() {
  const notice = $("workspace-notice");
  const error = (pending ?? state).workspaceError;
  notice.hidden = !pending && !error;
  $("workspace-warning").textContent = error ?? "The project changed. Reload to discard your unsaved design edits.";
  $("reload").hidden = !pending;
}

function applyRefresh(next, reload = false) {
  clearReview();
  clearQuote();
  clearTimeout(previewTimer);
  if (dirty && !reload) {
    pending = next;
    clearRendered();
  } else {
    const previous = state;
    pending = null;
    dirty = false;
    sync(next);
    if (!next.workspaceError) {
      applyProject(next, previous);
      updatePreview();
    }
  }
  updateNotice();
  lock(working);
}

function refresh() {
  if (polling) return polling;
  const known = pending ?? state;
  polling = rpc("refresh", { version: known.version }).then(result => {
    if (result.changed) applyRefresh(result.state);
  }).catch(() => {
    // A disconnected view retries on the next visible poll.
  }).finally(() => { polling = null; });
  return polling;
}

function poll(delay = 2000) {
  clearTimeout(pollTimer);
  if (document.hidden) return;
  pollTimer = setTimeout(async () => {
    if (!working) await refresh();
    poll();
  }, delay);
}

$("reload").onclick = () => {
  if (pending && !pending.workspaceError && !working) applyRefresh(pending, true);
};

function control(parent, name, value, update, props = {}, multiline = false) {
  const input = el(multiline ? "textarea" : "input", "", { ...props });
  if (input.type === "checkbox") input.checked = value;
  else input.value = value;
  input.addEventListener("input", () => {
    update(input.type === "checkbox" ? input.checked : input.type === "number" ? input.valueAsNumber : input.value);
  });
  const label = el("label", name);
  label.append(input);
  parent.append(label);
}

function editor() {
  const { data } = settings;
  const kind = state.kind;
  const fields = $("fields");
  fields.replaceChildren();
  const text = (root, source, key, name, max, rows) => control(root, name, source[key], value => { source[key] = value; },
    rows ? { rows, maxLength: max } : { maxLength: max }, Boolean(rows));
  if (kind === "carousel") text(fields, data, "kicker", "Cover label", 40);
  text(fields, data, "hook", "Opening hook", 130, 2);
  const details = el("details", "", { open: true });
  details.append(el("summary", kind === "starter" ? "Talking points" : "Slides"));
  const items = data.points ?? data.tips;
  for (const [i, item] of items.entries()) {
    const group = el("fieldset", "");
    group.append(el("legend", `${kind === "starter" ? "Point" : "Tip"} ${i + 1}`));
    text(group, item, "title", "Title", 70);
    text(group, item, "note", "Supporting text", kind === "starter" ? 110 : 200, 2);
    if (kind === "carousel") {
      const remove = el("button", `Remove tip ${i + 1}`, { type: "button" });
      remove.onclick = () => { items.splice(i, 1); editor(); changed(); fields.querySelector("summary")?.focus(); };
      group.append(remove);
    }
    details.append(group);
  }
  if (kind === "carousel" && items.length < 8) {
    const add = el("button", "Add tip", { type: "button" });
    add.onclick = () => {
      items.push({ title: "", note: "" }); editor(); changed();
      const groups = fields.querySelectorAll("fieldset");
      groups[groups.length - 1]?.querySelector("input").focus();
    };
    details.append(add);
  }
  fields.append(details);
  if (kind === "carousel") control(fields, "Include closing slide", settings.closing,
    value => { settings.closing = value; }, { type: "checkbox" });
  const split = el("div", "", { className: "split" });
  text(split, data, "cta", "Call to action", 90);
  text(split, data, "handle", "Handle or website", 36);
  fields.append(split);
  if (kind !== "starter") return;
  const timing = el("details", "");
  timing.append(el("summary", "Timing and music"));
  const numbers = el("div", "", { className: "split" });
  const number = (label, value, update, max = 180, step = 0.1) =>
    control(numbers, label, value, update, { type: "number", min: 0, max, step, required: true });
  for (const [i, value] of settings.timing.starts.entries()) {
    number(`Point ${i + 1} starts (s)`, value, next => { settings.timing.starts[i] = next; });
  }
  number("Closing starts (s)", settings.timing.end, next => { settings.timing.end = next; });
  number("Total duration (s)", settings.timing.duration, next => { settings.timing.duration = next; });
  number("Music level (0–1)", settings.musicLevel, next => { settings.musicLevel = next; }, 1, 0.01);
  timing.append(numbers);
  for (const [key, name, fallback, format] of [
    ["musicTrack", "Music track", "Project default", /\.(mp3|wav)$/i],
    ["backgroundVideo", "Background video", "No video", /\.mp4$/i],
  ]) {
    const label = el("label", name);
    const select = el("select", "");
    select.append(new Option(fallback, ""));
    if (key === "musicTrack") select.append(new Option("Built-in music", "synth"));
    for (const path of state.available.filter(file => format.test(file))) select.append(new Option(path.slice(7), path));
    if (settings[key] && settings[key] !== "synth" && !state.available.includes(settings[key])) {
      select.append(new Option(settings[key].slice(7) + " (unavailable)", settings[key]));
    }
    select.value = settings[key];
    select.oninput = () => { settings[key] = select.value; };
    label.append(select);
    timing.append(label);
  }
  fields.append(timing);
  const speech = el("details", "");
  speech.append(el("summary", "Narration script"));
  settings.speech.forEach((line, i) => control(speech, ["Hook", "Point 1", "Point 2", "Point 3", "Closing"][i],
    line, value => { settings.speech[i] = value; }, { rows: 2, maxLength: 350 }, true));
  fields.append(speech);
}

function clearReview() {
  reviewLoads++;
  staged = null;
  revokeInside(review);
  review.replaceChildren();
}

function clearQuote() {
  quote = null;
  revokeInside(quoteBox);
  quoteBox.replaceChildren();
}

function changed() {
  dirty = true;
  $("save-state").textContent = "Unsaved edits";
  discardStaged();
  lock(working);
  clearQuote();
  clearTimeout(previewTimer);
  previewTimer = setTimeout(updatePreview, 180);
}

function discardStaged() {
  const previous = staged;
  clearReview();
  if (previous) rpc("discard", { platform: previous.platform, id: previous.id }).catch(() => {});
}

function scale() {
  frame.style.transform = `scale(${viewport.clientWidth / 1080})`;
}

function seek(next) {
  position = next;
  $("scrub").value = next;
  $("position").textContent = state.kind === "starter" ? `${next.toFixed(1)} s` : `${next + 1} / ${Number($("scrub").max) + 1}`;
  if (frameReady) frame.contentWindow.postMessage({ channel, frame: next }, "*");
}

function pause() {
  if (animation) cancelAnimationFrame(animation);
  animation = null;
  if ($("play")) $("play").textContent = "Play";
}

function transport() {
  pause();
  const isVideo = state.kind === "starter";
  const max = isVideo ? settings.timing.duration : settings.data.tips.length + Number(settings.closing);
  const slider = el("input", "", { id: "scrub", type: "range", min: 0, max, step: isVideo ? 0.01 : 1 });
  slider.setAttribute("aria-label", isVideo ? "Video position" : "Slide");
  slider.oninput = () => { pause(); seek(slider.valueAsNumber); };
  const counter = el("output", "", { id: "position" });
  counter.setAttribute("for", "scrub");
  const children = [];
  if (isVideo) {
    const play = el("button", "Play", { id: "play", type: "button" });
    play.onclick = () => {
      if (animation) return pause();
      if (position >= max) seek(0);
      play.textContent = "Pause";
      const start = performance.now() - position * 1000;
      const tick = now => {
        seek(Math.min(max, (now - start) / 1000));
        if (position < max) animation = requestAnimationFrame(tick);
        else pause();
      };
      animation = requestAnimationFrame(tick);
    };
    children.push(play);
  } else {
    for (const [label, step] of [["Previous", -1], ["Next", 1]]) {
      const button = el("button", label, { type: "button" });
      button.onclick = () => seek(Math.min(max, Math.max(0, position + step)));
      children.push(button);
    }
  }
  $("transport").replaceChildren(...children, slider, counter);
  seek(Math.min(max, position ?? (isVideo ? 0.6 : 0)));
}

async function updatePreview() {
  const request = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
  channel = request;
  frameReady = false;
  clearTimeout(previewDeadline);
  $("preview-note").textContent = "Updating preview…";
  $("preview-note").dataset.error = false;
  try {
    const result = await rpc("preview", { settings, channel: request });
    if (channel !== request) return;
    transport();
    frame.src = "data:text/html;charset=utf-8," + encodeURIComponent(result.html);
    previewDeadline = setTimeout(() => {
      if (frameReady || channel !== request) return;
      $("preview-note").textContent = "The preview frame did not load. Check your host’s frame permissions.";
      $("preview-note").dataset.error = true;
    }, 8000);
  } catch (error) {
    if (channel !== request) return;
    $("preview-note").textContent = error.message;
    $("preview-note").dataset.error = true;
  }
}

window.addEventListener("message", event => {
  if (event.source !== frame.contentWindow || event.data?.channel !== channel) return;
  clearTimeout(previewDeadline);
  frameReady = event.data.ready === true;
  $("preview-note").dataset.error = !frameReady;
  $("preview-note").textContent = frameReady
    ? state.kind === "starter" ? "Live artwork · music and background video are included in the render." : ""
    : "The template preview could not load.";
  if (frameReady) seek(position);
});
new ResizeObserver(scale).observe(viewport);

function revokeInside(parent) {
  for (const element of parent.querySelectorAll("img,video,audio")) {
    const url = objectURLs.get(element);
    if (url) URL.revokeObjectURL(url);
    objectURLs.delete(element);
  }
}

async function loadMedia(container, files) {
  revokeInside(container);
  container.replaceChildren();
  await Promise.all(files.map(async ({ id, type, size, label }) => {
    const figure = el("figure", "");
    const tag = type.startsWith("image/") ? "img" : type.startsWith("audio/") ? "audio" : "video";
    const player = el(tag, "", tag === "img" ? { alt: label } : { controls: true, preload: "metadata", playsInline: true });
    if (tag !== "img") player.setAttribute("aria-label", label);
    const caption = el("figcaption", `Loading ${label.toLowerCase()}…`);
    figure.append(player, caption);
    container.append(figure);
    try {
      const blocks = [];
      let offset = 0;
      while (offset < size && figure.isConnected) {
        const result = await rpc("media", { id, offset });
        const bytes = Uint8Array.from(atob(result.base64), char => char.charCodeAt(0));
        if (bytes.length === 0) throw new Error("Empty media chunk.");
        blocks.push(bytes);
        offset += bytes.length;
      }
      if (!figure.isConnected) return;
      await new Promise((done, reject) => {
        player.addEventListener(tag === "img" ? "load" : "loadedmetadata", done, { once: true });
        player.addEventListener("error", () => reject(new Error(`Could not display ${label.toLowerCase()}.`)), { once: true });
        const url = URL.createObjectURL(new Blob(blocks, { type }));
        objectURLs.set(player, url);
        player.src = url;
      });
      caption.textContent = label;
    } catch (error) {
      caption.textContent = error.message;
      throw error;
    }
  }));
}

function clearRendered() {
  $("rendered").hidden = true;
  revokeInside($("rendered-media"));
  $("rendered-media").replaceChildren();
  $("rendered").open = false;
}

function sync(next) {
  state = next;
  $("save-state").textContent = dirty ? "Unsaved edits" : "Saved project";
  clearRendered();
  $("rendered").hidden = !state.rendered;
  updatePlatform();
}

function applyProject(next, previous) {
  if (previous?.kind !== next.kind) {
    const starter = next.kind === "starter";
    $("format").textContent = starter ? "Starter · 9:16" : "Carousel · 4:5";
    viewport.style.setProperty("--ratio", starter ? "9 / 16" : "4 / 5");
    viewport.style.setProperty("--frame-height", starter ? "1920px" : "1350px");
    const speech = $("media-type").querySelector('[value="speech"]');
    speech.hidden = speech.disabled = !starter;
    if (!starter && speech.selected) $("media-type").value = "image";
    $("media-type").onchange();
    position = undefined;
  }
  if (JSON.stringify(previous?.platforms) !== JSON.stringify(next.platforms)) {
    const select = $("platform");
    const platform = select.value;
    select.replaceChildren(...next.platforms.map(value => new Option(names[value], value)));
    if (next.platforms.includes(platform)) select.value = platform;
  }
  if (previous?.kind !== next.kind || JSON.stringify(settings) !== JSON.stringify(next.settings) ||
    JSON.stringify(previous?.available) !== JSON.stringify(next.available)) {
    settings = structuredClone(next.settings);
    editor();
  }
}

function updatePlatform() {
  $("title-label").hidden = $("platform").value !== "youtube";
  $("schedule").querySelector("button").disabled = working || dirty || Boolean(pending || state.workspaceError) || state.approved.includes($("platform").value);
}

async function showReview(value) {
  clearReview();
  const load = reviewLoads;
  staged = value;
  const card = el("article", "", { className: "receipt" });
  const title = el("h3", `${names[value.platform]} · Final preview`);
  const time = el("p", `${value.at.replace("T", " ")} · ${value.timezone} · ${value.instant.slice(11, 16)} UTC`);
  const rendered = el("div", "", { className: "media" });
  const approve = el("button", `Approve and queue for ${names[value.platform]}`, {
    type: "button", className: "primary", disabled: true,
  });
  approve.onclick = event => {
    if (!event.isTrusted || staged !== value || !value.ready || dirty) return;
    operation("Approving the reviewed post…", async () => {
      clearReview();
      sync(await rpc("approve", { platform: value.platform, id: value.id }));
      message(`Queued for ${names[value.platform]} at ${value.at.replace("T", " ")} · ${value.timezone}.`);
    });
  };
  card.append(title, time);
  if (value.title) card.append(el("p", value.title));
  if (value.topic) card.append(el("p", `Threads topic · ${value.topic}`));
  if (value.aiLabel) card.append(el("p", "With the AI label."));
  if (value.platform === "tiktok") card.append(el("p", "Delivery to TikTok drafts."));
  if (value.charge !== null) card.append(el("p", `Estimated X API charge · USD ${value.charge}`));
  card.append(el("p", value.caption || "Empty caption", { className: "caption" }));
  if (value.files.length) card.append(rendered);
  card.append(approve);
  review.append(card);
  await loadMedia(rendered, value.files.length ? value.files : []);
  if (load !== reviewLoads) return;
  value.ready = true;
}

design.addEventListener("input", changed);
design.addEventListener("submit", event => {
  event.preventDefault();
  operation("Saving edits…", async () => {
    const next = await rpc("save", { settings });
    dirty = false;
    clearReview();
    clearQuote();
    sync(next);
    message("Edits saved.");
    await updatePreview();
  });
});

$("render").onclick = () => {
  if (dirty) return;
  operation("Rendering the project…", async () => {
    clearReview();
    clearQuote();
    sync(await rpc("render"));
    message("Render ready. Open the media or stage a final review.");
  });
};

$("rendered").addEventListener("toggle", () => {
  const target = $("rendered-media");
  if ($("rendered").open && !target.children.length && state.renderedMedia.length) {
    loadMedia(target, state.renderedMedia).catch(error => message(error.message, true));
  }
});

$("media-type").onchange = () => {
  const speech = $("media-type").value === "speech";
  $("prompt-label").hidden = speech;
  $("prompt").required = !speech;
  clearQuote();
};
$("prompt").oninput = clearQuote;
$("generation").onsubmit = event => {
  event.preventDefault();
  if (dirty) return message("Save the current edits before requesting a quote.", true);
  operation("Requesting a quote…", async () => {
    clearQuote();
    const type = $("media-type").value;
    const result = await rpc("quote", { type, prompt: $("prompt").value });
    quote = result;
    const card = el("article", "", { className: "receipt" });
    const button = el("button", "Approve cost and generate", { type: "button", className: "primary" });
    button.onclick = click => {
      if (!click.isTrusted || quote !== result || dirty) return;
      operation("Generating the approved media…", async () => {
        clearQuote();
        clearReview();
        const generated = await rpc("generate", { id: result.id });
        const previous = state;
        sync(generated.state);
        if (!state.workspaceError) {
          applyProject(state, previous);
          await updatePreview();
        }
        updateNotice();
        const media = el("div", "", { className: "media" });
        quoteBox.append(el("p", generated.summary), media);
        if (generated.output) await loadMedia(media, [generated.output]);
        message("Generation complete.");
      });
    };
    card.append(el("h3", "Cost quote"), el("p", result.summary));
    if (result.check) {
      const list = el("ul");
      for (const line of result.check) list.append(el("li", line));
      card.append(el("p", "Worth changing in the prompt first:"), list);
    }
    card.append(button);
    quoteBox.append(card);
    message("Review the quote to continue.");
  });
};

$("platform").onchange = updatePlatform;
$("schedule").oninput = discardStaged;
$("schedule").onsubmit = event => {
  event.preventDefault();
  if (dirty) return message("Save the current edits before staging a review.", true);
  const platform = $("platform").value;
  operation("Preparing the final platform preview…", async () => {
    clearReview();
    const result = await rpc("stage", { platform, caption: $("caption").value, title: $("title").value, at: $("at").value });
    await showReview(result);
    message("Final preview ready for your approval.");
  });
};

try {
  call = await connect();
  state = await rpc("state");
  $("project").textContent = state.label;
  $("workspace").hidden = false;
  sync(state);
  applyProject(state);
  updateNotice();
  lock(false);
  scale();
  if (!state.workspaceError) updatePreview();
  document.addEventListener("visibilitychange", () => poll(0));
  window.addEventListener("focus", () => poll(0));
  poll();
  message("Studio ready.");
} catch (error) {
  message(error.message, true);
}
