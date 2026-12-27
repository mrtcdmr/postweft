// runs in the browser: draws what gpu.js asks for and sends the picture back, the top row first
const sheet = document.createElement("canvas"),
  gl = sheet.getContext("webgl2", { alpha: true, antialias: false });
const programs = new Map(),
  textures = [];
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
// pictures come with their top row first and shaders think from the bottom up, so both ways are turned here
const VERTEX = `#version 300 es
layout(location = 0) in vec2 p; out vec2 _uv; void main() { _uv = vec2(0.5 * p.x + 0.5, 0.5 - 0.5 * p.y); gl_Position = vec4(p, 0.0, 1.0); }`;
const HEAD = `#version 300 es
precision highp float; precision highp int;
in vec2 _uv; out vec4 _color; uniform sampler2D from, to; uniform float progress, ratio;
vec4 getFromColor(vec2 uv) { return texture(from, vec2(uv.x, 1.0 - uv.y)); }
vec4 getToColor(vec2 uv) { return texture(to, vec2(uv.x, 1.0 - uv.y)); }
#line 1
`;
async function program(url, name) {
  if (programs.has(url)) return programs.get(url);
  const src = await (await fetch(url)).text(),
    p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, `${HEAD}${src}\nvoid main() { _color = vec4(transition(_uv).rgb, 1.0); }`]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`the transition ${name} does not compile: ${gl.getShaderInfoLog(s).trim()}`);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`the transition ${name} does not link: ${gl.getProgramInfoLog(p)}`);
  programs.set(url, p);
  return p;
}
// values: { name: { type, value } }; a sampler2D has the number of its picture as value
async function transition({ name, url, u, values, w, h }, pics) {
  const p = await program(url, name),
    at = (n) => gl.getUniformLocation(p, n);
  if (sheet.width !== w || sheet.height !== h) [sheet.width, sheet.height] = [w, h];
  gl.viewport(0, 0, w, h);
  gl.useProgram(p);
  pics.forEach(({ w, h, px }, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, (textures[i] ||= gl.createTexture()));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  });
  gl.uniform1i(at("from"), 0);
  gl.uniform1i(at("to"), 1);
  gl.uniform1f(at("progress"), u);
  gl.uniform1f(at("ratio"), w / h);
  for (const [n, { type, value }] of Object.entries(values)) {
    const v = [].concat(value).map(Number),
      l = at(n);
    if (!l) continue;
    if (type === "sampler2D") gl.uniform1i(l, v[0]);
    else gl[`uniform${v.length}${/^(int|bool|[ib]vec)/.test(type) ? "iv" : "fv"}`](l, v);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return { px, area: [0, 0, w, h] };
}
const kinds = { transition, three: async (job, pics) => (await import("./three.js")).draw(job, pics) };
window.work = async (job) => {
  const pics = await Promise.all(job.sizes.map(async ([w, h], i) => ({ w, h, px: new Uint8Array(await (await fetch(`in/${i}`)).arrayBuffer()) })));
  const { px, area } = await kinds[job.kind](job, pics);
  await fetch("out", { method: "POST", body: new Blob([px]) }); // the bare array takes ten times as long
  return area;
};
