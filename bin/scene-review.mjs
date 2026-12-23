#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { reviewCatalog } from "../lib/scene-review.mjs";

const [file, option] = process.argv.slice(2);
if (!file || (option && option !== "--youtube")) throw Error("Usage: node bin/scene-review.mjs catalog.json [--youtube]");
const {items, locale} = JSON.parse(readFileSync(file, "utf8"));
const now = Date.now();
const reviews = reviewCatalog(items,{locale,now});
if (option) {
  const {config} = await import("../lib/config.mjs");
  if (!config.adaptive?.retention) throw Error("Enable adaptive.retention and reconnect YouTube for Analytics");
  const {watchCurve} = await import("../lib/youtube.mjs");
  const date = ms => new Date(ms).toISOString().slice(0,10);
  for (const r of reviews) {
    const v=items.find(x=>x.id===r.id && x.public===true && !x.excluded);
    try {
      v.curve=await watchCurve(v.id,date(Date.parse(v.published)-86400000),date(now));
      r.retention=reviewCatalog([v],{locale,now})[0].retention;
    } catch (e) {
      r.retention={status:"unavailable",dips:[]};
      console.error(r.id, e.message);
      process.exitCode=1;
    }
  }
}
console.log(JSON.stringify(reviews,null,2));
