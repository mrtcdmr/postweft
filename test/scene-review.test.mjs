import test from "node:test";
import assert from "node:assert/strict";
import { retention, reviewCatalog } from "../lib/scene-review.mjs";
const scenes=[{at:0,label:"open",text:"Dollar rate"},{at:3,label:"wage",text:"Wage comparison"}];
test("retention maps intervals across scene cuts and keeps rewatches",()=>{
  const r=retention(10,scenes,[[0.4,.7],[0.2,1.2],[0.7,.8]]);
  assert.deepEqual(r.dips,[{from:2,to:4,points:50,scenes:["open","wage"]}]);
  assert.equal(retention(10,scenes,[]).status,"pending");
  assert.deepEqual(retention(10,scenes,[[0,.4],[1,.6]]).dips,[]);
  assert.throws(()=>retention(10,scenes,[[0,1],[0,null]]));
  assert.throws(()=>retention(10,[...scenes,{at:2,label:"bad"}],[]));
});
test("only earlier public videos with overlapping topics are linked",()=>{
  const p={id:"x",published:"2026-01-01",public:true,topics:["money"],evergreen:true,duration:10,scenes,
    title:"Dollar rate 45",opening:"Dollar rate",question:"Which topic next?"};
  const r=reviewCatalog([p,{...p,id:"f",published:"2026-02-01"},{...p,id:"h",public:false},
    {...p,id:"z",excluded:true},{...p,id:"y",published:"2026-01-09"}],{now:Date.parse("2026-01-10")});
  assert.equal(r.length,2);
  assert.equal(r[0].revisit,true);
  assert.equal(r[1].revisit,false);
  assert.deepEqual(r[1].related,[{id:"x",common:["money"]}]);
  assert.deepEqual(r[0].titleCheck.missingNumbers,["45"]);
});
