// WebGL for scenes: ready-made transitions (through.js) and things with depth (solid.js). A browser without a window draws
// them, on the processor where there is no graphics card. A scene must be finished when its function returns, so this side
// waits until the picture is back: ask(x, { kind: "transition", … }, [canvas, canvas], w, h) draws it on x, w × h pixels
const path = require("path");
const { Worker, MessageChannel, receiveMessageOnPort } = require("worker_threads");
const { createCanvas, ImageData } = require("@napi-rs/canvas");
const bell = new Int32Array(new SharedArrayBuffer(4));
let line = null; // to browser.js, which runs in a thread of its own
function start() {
  const { port1, port2 } = new MessageChannel();
  new Worker(path.join(__dirname, "browser.js"), { workerData: { bell, port: port2 }, transferList: [port2] }).unref();
  port1.unref();
  line = port1;
  process.on("exit", () => {
    try {
      send({ kind: "close" }, [], 5000);
    } catch {}
  });
}
function send(job, give, patience) {
  Atomics.store(bell, 0, 0);
  line.postMessage(job, give);
  if (Atomics.wait(bell, 0, 0, patience) === "timed-out") throw new Error(`the browser did not finish within ${patience / 1000} s: ${job.kind} ${job.name || ""}`);
  const got = receiveMessageOnPort(line).message;
  if (got.error) throw new Error(got.error);
  return got;
}
const pixels = (c) => {
  if (!c.getContext) {
    const [i, w, h] = [c, c.width, c.height]; // a picture from assets/
    (c = createCanvas(w, h)).getContext("2d").drawImage(i, 0, 0, w, h);
  }
  return c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
};
function ask(x, job, pictures, w, h) {
  if (!line) start();
  const given = pictures.map((c) => new Uint8Array(pixels(c)).buffer),
    { px, area } = send({ ...job, w, h, sizes: pictures.map((c) => [c.width, c.height]), given }, given, 120000),
    [X, Y, W, H] = area,
    c = createCanvas(W, H);
  c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(px, 0, W * H * 4), W, H), 0, 0);
  x.drawImage(c, X, Y);
}
// off: checks that only count what is drawn do not need the real picture, and it takes a tenth of a second
module.exports = { ask, off: false };
