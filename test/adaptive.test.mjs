import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { applyReview, capture, evidence, newState, reviewGroup, stages } from "../lib/adaptive.mjs";
import { readResearch } from "../lib/adaptive-research.mjs";

const now = Date.now(), group = "youtube/short/weekday";
const post = { platform: "youtube", kind: "short", id: "one", views: 42, at: new Date(now - 8 * 86400000).toISOString() };
const local = () => ({ weekday: 1, time: "18:00" });
const answer = { action: "test", reason: "Both medians agree", sources: ["https://support.google.com/youtube/answer/141805"] };
function history() {
  const state = newState();
  for (let i = 0; i < 6; i++) {
    for (const step of stages) capture(state, { ...post, id: String(i), views: i < 3 ? 200 : 100 },
      Date.parse(post.at) + step * 60000, () => ({ weekday: 1, time: i < 3 ? "18:00" : "17:00" }));
  }
  return state;
}

test("six checkpoints, no duplicates, late fills, unknown numbers or trailer leakage", () => {
  const s = history();
  assert.equal(s.samples.length, 36);
  const at = Date.parse(post.at);
  for (const [p, age] of [[{ ...post, id: "0" }, 30], [post, 44], [{...post,views:null},120], [{...post,kind:"trailer"},720]])
    assert.equal(capture(s, p, at + age * 60000, local), undefined);
  assert.equal(s.samples[0].likes, undefined);
  assert.equal(evidence(s, group, 2880, now).preferred, "18:00");
  s.samples.shift();
  s.samples.shift();
  assert.equal(evidence(s, group, 2880, now).preferred, null);
});

test("guided mode requires current approval, autonomous rollback needs an observed variant", () => {
  const s = history();
  const r = reviewGroup(s, group, 2880, now, answer, "guided");
  assert.deepEqual(s.active, {});
  assert.throws(() => applyReview(s, r, now + 86400001));
  applyReview(s, r, now);
  assert.equal(s.active[group].time, "18:00");
  const revert = { ...answer, action: "revert" };
  assert.throws(() => reviewGroup(s, group, 10080, now, revert, "autonomous"));
  capture(s, {...post, id:"treated", variant:r.id, at:new Date(now + 1000).toISOString()}, now + 7*86400000 + 1000, local);
  reviewGroup(s, group, 10080, now + 7*86400000 + 1000, revert, "autonomous");
  assert.deepEqual(s.active, {});
});

test("unverified citations and missing retention cannot create a hook", () => {
  const line = item => JSON.stringify({type:"item.completed",item});
  const event = line({type:"agent_message",text:JSON.stringify(answer)});
  assert.throws(() => readResearch("youtube", event));
  assert.throws(() => readResearch("youtube",line({type:"web_search",query:answer.sources[0]+".fake"})+"\n"+event));
  assert.deepEqual(readResearch("youtube",line({type:"web_search",query:answer.sources[0]})+"\n"+event),answer);
  assert.throws(() => reviewGroup(newState(), group, 2880, now, {...answer,hook:"Try a question"}, "autonomous"));
});

test("active times respect the brand, mode, weekday, blackout and existing queue", t => {
  const home = mkdtempSync(join(tmpdir(), "pw-adaptive-"));
  t.after(() => rmSync(home, { recursive:true, force:true }));
  const write = (name, value) => writeFileSync(join(home, name+".json"),JSON.stringify(value));
  const run = (...args) => execFileSync(process.execPath, args, { encoding:"utf8",env:{...process.env,POSTWEFT_HOME:home} }).trim();
  write("config",{timezone:"UTC", adaptive:{mode:"autonomous"}});
  run("bin/adaptive.mjs","report");
  write("state/adaptive",{ active:{ [group]:{time:"18:00"} } });
  const schedule = {youtube:{days:{"1":[["17:00","19:00"]]}}};
  write("slots",schedule);
  const slot = () => run("--input-type=module","-e",'import {nextSlot} from "./lib/slots.mjs";console.log(nextSlot("youtube","video",{after:new Date("2026-12-21T16:00Z")}))');
  assert.equal(slot(),"2026-12-21T18:00");
  write("slots",{...schedule,blackout:["18:00","19:00"]});
  assert.equal(slot(),"2026-12-21T17:00");
  write("slots",schedule);
  write("queue/taken",{platform:"youtube",at:"2026-12-21T18:00"});
  assert.equal(slot(),"2026-12-21T17:00");
  assert.match(readFileSync(join(home,"queue/taken.json"),"utf8"),/18:00/);
  write("config",{timezone:"UTC", adaptive:{mode:"manual"}});
  assert.equal(slot(),"2026-12-21T17:00");
});

test("hook guidance requires three actual retention samples and cannot leak between formats", () => {
  const s = newState();
  const hook = { ...answer, hook: "Start with a concrete number." };
  for (let i = 0; i < 3; i++) {
    capture(s, { ...post, id: String(i), opening:"A title", stayPct:20+i },
      Date.parse(post.at)+2880*60000, local);
  }
  assert.throws(() => reviewGroup(s, group, 2880, now, hook, "manual"));
  reviewGroup(s, group, 2880, now, hook, "autonomous");
  assert.equal(s.active[group].hook, hook.hook);
  assert.equal(s.active["youtube/long/weekday"], undefined);
  assert.equal(s.active["youtube/short/weekend"], undefined);
});

test("public API adapters exclude private videos and preserve missing metrics", async t => {
  const home = mkdtempSync(join(tmpdir(), "pw-feed-"));
  t.after(() => rmSync(home, {recursive:true, force:true}));
  writeFileSync(join(home,"config.json"), JSON.stringify({youtube:{},instagram:{userId:"1"},tiktok:{},threads:{},
    adaptive:{youtubeKind:"short",tiktok:true}}));
  const script = `
    import { collect } from "./lib/adaptive-feed.mjs";
    const at = new Date(Date.now()-31*60000).toISOString();
    const responses = {
      "/token": {access_token:"test"},
      "/youtube/v3/channels":{items:[{id:"1",contentDetails:{relatedPlaylists:{uploads:"p"}}}]},
      "/youtube/v3/playlistItems":{items:[{contentDetails:{videoId:"v"},snippet:{}}]},
      "/youtube/v3/videos":{items:[{status:{privacyStatus:"private"}},{id:"v",status:{privacyStatus:"public"},snippet:{publishedAt:at},statistics:{viewCount:"25"}}]},
      "/v2/oauth/token/":{access_token:"test"},
      "/v2/video/list/":{data:{videos:[{id:"t",create_time:Date.parse(at)/1000,view_count:3}]}},
      "/v23.0/1/media":{data:[{id:"r",timestamp:at,media_product_type:"REELS"}]},
      "/v23.0/r/insights":{data:[{name:"views",values:[{value:12}]},{name:"ig_reels_avg_watch_time",values:[{value:9000}]}]},
      "/v1.0/me/threads":{data:[{id:"m",timestamp:at,media_type:"TEXT_POST"}]},
      "/v1.0/m/insights":{data:[{name:"views",total_value:{value:10}}]}
    };
    globalThis.fetch=async u=>Response.json(responses[new URL(u).pathname]);
    const errors=[];
    const rows=await collect({samples:[]},Date.now(),errors);
    console.log(JSON.stringify({rows,errors}));
  `;
  const env = { ...process.env, POSTWEFT_HOME:home };
  for (const name of ["YOUTUBE_CLIENT_ID","YOUTUBE_CLIENT_SECRET","YOUTUBE_REFRESH_TOKEN","INSTAGRAM_TOKEN","THREADS_TOKEN",
    "TIKTOK_CLIENT_KEY","TIKTOK_CLIENT_SECRET","TIKTOK_REFRESH_TOKEN"]) env[name]="test";
  const {rows,errors}=JSON.parse(execFileSync(process.execPath,["--input-type=module","-e",script],{env}));
  assert.deepEqual(errors,[]);
  assert.deepEqual(rows.map(p=>p.views),[25,12,10,3]);
  assert.equal(rows[1].avgSeconds,9);
  assert.equal(rows[3].shares,undefined);
});
