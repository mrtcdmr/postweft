// the page of the preview: a film strip that fills up, the sound as its clock, and what is wrong in the files, if anything is
const $ = (id) => document.getElementById(id);
const TR = navigator.language.startsWith("tr"),
  tr = (a, b) => (TR ? b : a);
document.documentElement.lang = tr("en", "tr");
const view = $("film"),
  x = view.getContext("2d"),
  strip = $("time"),
  y = strip.getContext("2d"),
  audio = new Audio();
let s = null, // the last state from the server
  have = new Set(),
  at = 0, // second
  playing = false,
  begun = [0, 0], // without sound: when it started, and where
  shown = "",
  zones = false,
  spot = null;
const pictures = new Map(); // number → Image of this generation
$("zones").textContent = tr("What the apps cover", "Uygulamaların örttüğü yer");
$("full").textContent = tr("This frame in full size", "Bu kare, tam boy");
const label = () => ($("play").textContent = playing ? tr("Pause", "Durdur") : tr("Play", "Oynat"));
label();
const post = (what, body) => fetch(what, { method: "POST", body: String(body) }).catch(() => {});
const last = () => Math.ceil(s.film.seconds * s.film.rate) - 1;
const number = (t) => Math.min(last(), Math.max(0, Math.floor(t * s.film.rate + 1e-6)));
function picture(i) {
  if (!pictures.has(i)) {
    const p = new Image();
    p.src = `f/${s.gen}/${i}`;
    p.onload = () => (p.there = true);
    p.onerror = () => pictures.delete(i);
    pictures.set(i, p);
    if (pictures.size > 400) pictures.delete(pictures.keys().next().value);
  }
  return pictures.get(i);
}
function show() {
  if (!s?.film) return;
  const i = number(at);
  for (let k = i; k < i + s.film.rate * 1.5; k++) if (have.has(k)) picture(k); // what comes next is already on its way
  let k = i;
  while (k >= 0 && k > i - s.film.rate * 3 && !pictures.get(k)?.there) k--; // not drawn yet: the one before it stays
  const p = pictures.get(k);
  if (!p?.there) return;
  const key = `${s.gen} ${k} ${zones} ${spot}`;
  if (key === shown) return;
  shown = key;
  if (view.width !== p.naturalWidth || view.height !== p.naturalHeight) [view.width, view.height] = [p.naturalWidth, p.naturalHeight];
  const [W, H] = [view.width, view.height];
  x.drawImage(p, 0, 0);
  if (zones && s.film.clear) {
    const { top, bottom, side } = s.film.clear;
    x.fillStyle = "#e0402c55";
    x.fillRect(0, 0, W, H * top);
    x.fillRect(0, H * bottom, W, H * (1 - bottom));
    x.fillRect(W * 0.88, H * 0.45, W * 0.12, H * (bottom - 0.45)); // the buttons at the right
    if (side) for (const a of [0, 1 - side]) x.fillRect(W * a, H * top, W * side, H * (bottom - top));
  }
  if (spot) {
    x.strokeStyle = "#fff";
    x.lineWidth = 3;
    x.beginPath();
    x.arc(spot[0] * W, spot[1] * H, 15, 0, 7);
    x.stroke();
    x.strokeStyle = "#000";
    x.lineWidth = 1;
    x.stroke();
  }
}
function timeline() {
  const k = devicePixelRatio || 1,
    [w, h] = [strip.clientWidth, strip.clientHeight];
  if (strip.width !== Math.round(w * k)) [strip.width, strip.height] = [Math.round(w * k), Math.round(h * k)];
  y.setTransform(k, 0, 0, k, 0, 0);
  y.clearRect(0, 0, w, h);
  if (!s?.film) return;
  const { seconds, rate, marks, lines } = s.film,
    X = (t) => (t / seconds) * w;
  y.font = "12px system-ui, sans-serif";
  y.fillStyle = "#2a2d32";
  y.fillRect(0, 22, w, 22);
  y.fillStyle = "#5d7f8c";
  for (const i of have) y.fillRect(X(i / rate), 22, w / (seconds * rate) + 0.6, 22);
  y.save();
  for (const l of lines) {
    y.fillStyle = "#34373d";
    y.fillRect(X(l.from), 50, X(l.to) - X(l.from) - 1, 20);
    y.save();
    y.beginPath();
    y.rect(X(l.from), 50, X(l.to) - X(l.from) - 3, 20);
    y.clip();
    y.fillStyle = "#c9ccd1";
    y.fillText(l.text, X(l.from) + 5, 64);
    y.restore();
  }
  y.restore();
  let free = -9;
  for (const [n, t] of Object.entries(marks).sort((a, b) => a[1] - b[1])) {
    y.fillStyle = "#e8b44a";
    y.fillRect(X(t), 16, 1.5, 32);
    if (X(t) < free) continue; // no room for its name
    y.fillText(n, X(t) + 4, 13);
    free = X(t) + 10 + y.measureText(n).width;
  }
  y.fillStyle = "#fff";
  y.fillRect(X(at) - 1, 12, 2.5, 60);
}
function status() {
  if (!s) return;
  $("error").hidden = !s.error;
  $("error").textContent = s.error;
  $("notes").textContent = s.notes.join("\n");
  const all = s.film ? last() + 1 : 0,
    part = all ? Math.floor((100 * have.size) / all) : 0;
  $("status").textContent = [
    s.error ? "" : !s.film ? tr("loading the film…", "film yükleniyor…") : part < 100 ? tr(`drawing ${part}%`, `çiziliyor %${part}`) : tr("all drawn", "hepsi çizildi"),
    !s.sound ? tr("no sound yet", "henüz ses yok") : s.sound.old ? tr("the sound is older than its files", "ses, dosyalarından eski") : "",
  ].filter(Boolean).join(" · ");
}
function go(t) {
  at = Math.max(0, Math.min(s.film.seconds - 0.001, t));
  if (s.sound) audio.currentTime = at;
  begun = [performance.now(), at];
  if (!playing) picture(number(at)); // is drawn at once if it is not there yet
}
function play(on) {
  playing = on;
  if (on && at > s.film.seconds - 0.1) go(0);
  begun = [performance.now(), at];
  if (s.sound) on ? audio.play().catch(() => {}) : audio.pause();
  label();
  if (!on) picture(number(at));
}
let told = -1;
function tick() {
  if (s?.film) {
    if (playing) {
      at = s.sound && !audio.paused ? audio.currentTime : begun[1] + (performance.now() - begun[0]) / 1000;
      if (at >= s.film.seconds - 0.02) play(false);
    }
    show();
    $("clock").textContent = `${at.toFixed(2)} s`;
    $("full").href = `full/${at.toFixed(3)}`;
  }
  timeline();
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
setInterval(() => {
  if (s?.film && number(at) !== told) post("head", (told = number(at)));
}, 400);

const news = new EventSource("events");
news.addEventListener("state", (e) => {
  const was = s;
  s = JSON.parse(e.data);
  have = new Set(s.have);
  if (was?.gen !== s.gen) pictures.clear();
  if (s.sound && was?.sound?.made !== s.sound.made) {
    audio.src = `sound/${s.sound.made}`;
    audio.currentTime = at;
    if (playing) audio.play().catch(() => {});
  }
  $("version").replaceChildren(...s.names.map((n) => new Option(n, n, false, n === s.name)));
  $("version").hidden = s.names.length < 2;
  $("zones").hidden = !s.film?.clear;
  if (s.film && at > s.film.seconds) at = 0;
  if (s.film && !s.error) picture(number(at));
  status();
});
news.addEventListener("have", (e) => {
  const { gen, i } = JSON.parse(e.data);
  if (gen === s?.gen) have.add(i);
  status();
});
news.onerror = () => ($("status").textContent = tr("the preview has ended: python3 make.py preview", "önizleme kapandı: python3 make.py preview"));

$("play").onclick = () => s?.film && play(!playing);
$("version").onchange = (e) => post("version", e.target.value);
$("zones").onclick = () => $("zones").setAttribute("aria-pressed", (zones = !zones));
const drag = (e) => s?.film && go(((e.clientX - strip.getBoundingClientRect().left) / strip.clientWidth) * s.film.seconds);
strip.onpointerdown = (e) => {
  strip.setPointerCapture(e.pointerId);
  drag(e);
};
strip.onpointermove = (e) => e.buttons && drag(e);
// a touch on the picture gives the second and the place in the film's own pixels, to tell whoever draws it what is meant
view.onclick = (e) => {
  const r = view.getBoundingClientRect();
  spot = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  const text = `${at.toFixed(2)} s, x ${Math.round(spot[0] * s.film.W)}, y ${Math.round(spot[1] * s.film.H)}`;
  $("spot").hidden = false;
  $("spot").value = text;
  $("spot").select();
  navigator.clipboard?.writeText(text).catch(() => {});
};
addEventListener("keydown", (e) => {
  if (!s?.film || /SELECT|BUTTON|A/.test(e.target.tagName) && e.key === " ") return;
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (e.key === " ") play(!playing);
  else if (step) go(e.shiftKey ? at + step : (number(at) + step + 0.01) / s.film.rate);
  else return;
  e.preventDefault();
});
