// Reads the prompt of a generated picture or clip before it costs anything: what contradicts itself, what the model cannot know,
// what ends up as writing in the picture. These are objections, no verdict: a prompt without one can still be a dull idea.
const CAMERA = {
  "goes in": /\b(?:push(?:es|ing)?[- ]?in|doll(?:y|ies)[- ](?:in|forward)|zoom(?:s|ing)?[- ]?in|moves? (?:in|closer|towards?))\b/i,
  "goes back": /\b(?:pull(?:s|ing)?[- ]?(?:back|out)|doll(?:y|ies)[- ](?:out|back)|zoom(?:s|ing)?[- ]?out)\b/i,
  pans: /\b(?:whip[- ])?pan(?:s|ning)?\b(?! of)/i,
  tilts: /\btilt(?:s|ing)? (?:up|down)\b|\bcamera tilts?\b/i,
  circles: /\b(?:orbit(?:s|ing)?|(?:camera|shot) circles|360[- ](?:degree|arc))\b/i,
  travels: /\btracking(?: shot)?\b|\bcamera (?:follows|tracks|glides|flies|travels)\b|\btruck(?:s|ing)? (?:left|right)\b/i,
  rises: /\b(?:crane (?:shot|up|down)|jib|camera (?:rises|descends))\b/i,
  "stands still": /\b(?:static|locked(?:[- ]off)?|fixed|still|motionless) (?:camera|shot|frame)\b|\bcamera (?:is |stays |remains |stands )?(?:locked|static|still|fixed)\b/i,
};
const AGAINST = [
  ["night", /\b(?:night|midnight|moonlight|moonlit)\b/i, "day", /\b(?:noon|midday|daylight|sunlight|sunny|sunrise|morning|golden hour)\b/i],
  ["hard light", /\b(?:hard|harsh) (?:\w+ )?light\b/i, "soft light", /\b(?:soft|diffused) (?:\w+ )?light\b/i],
  ["slow", /\b(?:slow(?:ly)?|unhurried|gentle|gently)\b/i, "fast", /\b(?:fast|rapid(?:ly)?|frantic|quick(?:ly)?|hectic)\b/i],
  ["empty", /\b(?:empty|deserted|abandoned)\b/i, "crowded", /\b(?:crowd(?:ed|s)?|busy|packed)\b/i],
  ["plain", /\b(?:minimal(?:ist)?|sparse)\b/i, "rich", /\b(?:intricate|cluttered|ornate|highly detailed)\b/i],
];
const MORE = /\b(?:and )?then\b|\bafter that\b|\bafterwards\b|\bnext,|\bfinally\b|\bsuddenly\b/gi;
const words = (s) => s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [];
const found = (text, rule) => [...new Set([...text.matchAll(rule)].map((m) => m[0].trim()))];

// Options: type image, cutout or video; seconds and shape of the clip that will really be made
export function checkPrompt(prompt, { type = "video", seconds = 0, shape = "" } = {}) {
  const out = [], say = (s) => out.push(s), video = type === "video";
  const text = String(prompt || "").replace(/[“”„]/g, '"');
  const spoken = [...text.matchAll(/"([^"]+)"|\b(?:says|asks|whispers|shouts|voice-?over)(?: [\w ,-]{0,40})?: *([^"\n]+)/gi)].map((m) => m[1] || m[2]);
  const plain = text.replace(/"[^"]*"/g, '""'); // what is said may contain anything
  if (/[ğışĞİŞ]/.test(plain) || /\b(?:ve|bir|ile|kamera|sahne)\b/i.test(plain))
    return ["this prompt is not in English: the check reads only English, so nothing in it has been looked at"];

  const back = found(plain, /\b(?:as before|like before|as established|previous(?:ly)?|same as|continu(?:es|ing) from|(?<![\n#*([] ?|^)(?:scene|shot|clip|segment) \d+(?:\.\d+)?(?! ?[:(\]—–-])|the same (?!time|moment|direction|way|height|speed|size|colou?r|spot)\w+|still (?:wet|open|broken|holding|burning|bleeding|wearing))\b/gi);
  if (back.length) say(`"${back.join('", "')}": the model has seen no other clip. Say in full what is there now`);
  const signs = [...found(plain, /\b\d{4,5} ?K\b/g), ...found(plain, /#[0-9a-f]{6}\b/gi), ...found(plain.replace(/\[?\d?\d:\d\d ?[-–] ?\d?\d:\d\d\]?/g, ""), /\b\d?\d:\d\d(?::\d\d)?\b(?! ?(?:aspect|ratio|format))/g).filter((v) => !/^(?:16:9|9:16|21:9)$/.test(v))];
  if (signs.length) say(`${signs.join(", ")}: numbers and codes like to appear as writing in the picture. Say it in words, such as "warm lamplight"`);
  const quiet = plain.replace(/\b(?:no|without|not any|never any)\b[^.;\n]*/gi, "");
  if (/\blogos?\b|\bbrand mark\b/i.test(quiet)) say("a logo is never drawn twice the same: leave a calm place for it and lay the real one over it");
  if (video && /\b(?:text|caption|subtitle|title|headline|lettering|slogan|sign that (?:says|reads))s?\b/i.test(quiet)) say("writing in a clip wobbles and is misspelt: leave it out and set it over the clip");
  for (const [a, one, b, other] of AGAINST)
    if (one.test(quiet) && other.test(quiet)) say(`${a} and ${b} at once ("${quiet.match(one)[0]}", "${quiet.match(other)[0]}"): which one is it?`);
  const empty = found(quiet, /\b(?:cinematic|beautiful|stunning|epic|amazing|breathtaking|masterpiece|high[- ]quality|award[- ]winning|photorealistic|hyper[- ]?realistic|8k|4k|professional)\b/gi);
  if (empty.length > 1) say(`${empty.join(", ")}: nobody can film these words. Name the light, the material, the distance instead`);
  const ratio = found(plain, /\b(?:16:9|9:16|1:1|4:3|21:9)\b/g).filter((v) => shape && v !== shape);
  if (ratio.length) say(`the prompt wants ${ratio[0]}, but the file will be ${shape}`);
  const count = words(text).length;
  if (count > 220) say(`${count} words: in long prompts a part is simply ignored. What a reference picture shows need not be described as well`);

  const missing = [];
  if (!/\b(?:light(?:s|ing|ed)?|lit|lamps?|lamplight|sun(?:light|set|rise|ny)?|dusk|dawn|night|noon|morning|evening|overcast|shadows?|candle(?:light)?|glow(?:s|ing)?|neon|daylight|moonlight|backlit)\b/i.test(plain)) missing.push("where the light comes from");
  if (video) {
    const moves = Object.keys(CAMERA).filter((k) => CAMERA[k].test(quiet));
    if (moves.length > 1) say(`the camera ${moves.join(" and ")}: one movement per clip, or none of them comes out right`);
    if (!moves.length && !/\b(?:handheld|camera)\b/i.test(quiet)) missing.push("what the camera does");
    if (!/\b(?:wide|medium|full|establishing|two-)[- ]?(?:\w+ )?shot\b|\bclose[- ]?up\b|\bclose on\b|\bmacro\b|\baerial\b|\bfull[- ]body\b|\b(?:waist|chest)[- ]up\b|\bfills? the frame\b|\bfrom (?:far|above|below|behind)\b|\bextreme close\b|\bPOV\b|\boverhead\b|\btop[- ]down\b|\bover[- ]the[- ]shoulder\b|\b(?:low|high|eye)[- ](?:level|angle)\b/i.test(plain)) missing.push("how near we are");
    if (!spoken.length && !/\b(?:audio|sounds?|sfx|silen(?:t|ce)|hear|ambien(?:t|ce)|music|hum|noise|voices?)\b/i.test(plain)) missing.push("what is heard, or that it is silent");
    if (/\btripod\b/i.test(quiet)) say('"tripod": it may stand in the picture. Say "static shot, no camera movement"');
    if (!spoken.length) {
      const mute = /\b(?:no|without|not any) (?:\w+,? (?:or )?)?(?:dialogue|speech|talking|voices?|one speaks)\b|\b(?:nobody|no one|none of them) (?:speaks|talks|says)\b|\b(?:is|are|stays?|completely|intentional(?:ly)?) silen(?:t|ce)\b|\bdoes not (?:speak|talk)\b/i;
      const mouth = quiet.match(/\b(?:lips?|mouths?|about to (?:speak|say)|speaks|speaking|talks|talking)\b/i);
      if (mouth) say(`"${mouth[0]}" in a clip without words: that alone makes the model speak. Let eyes, hands or shoulders show it`);
      else if (!mute.test(plain)) missing.push("that nobody speaks (otherwise words may be invented)");
    } else if (spoken.some((s) => /\.\.\.|…/.test(s))) say("dots inside a spoken line: the voice stops dead there. Use a comma");
    const told = found(plain, /\b\d+(?:\.\d+)?[- ]?(?:seconds?|secs?)\b/gi).map((v) => parseFloat(v));
    if (seconds && told.some((v) => v > seconds)) say(`the prompt speaks of ${Math.max(...told)} s, the clip has ${seconds}`);
    const events = (plain.match(MORE) || []).length + 1;
    if (events > 1 && events > (seconds || 8) / 3) say(`${events} events one after the other${seconds ? ` in ${seconds} s` : ""}: one, and room to see what it does. The rest belongs into the next clip`);
    const said = words(spoken.join(" ")).length;
    if (said > (seconds || 8) * 2.3) say(`${said} words are spoken${seconds ? ` in ${seconds} s` : ""}: about ${Math.floor((seconds || 8) * 2.3)} can be said in that time`);
  }
  if (missing.length) say(`not said, so the model decides: ${missing.join("; ")}`);
  return out;
}

// A film of several clips in one file:
//   @Mira: a woman of about sixty, grey plait, green wool coat      who and what comes back, described once
//   ## 1 The letter                                                 one clip, or "## 1 The letter (8 s)"
//   Close-up. @Mira opens …
// Every clip gets the whole description, word for word the same: the model remembers nothing from one clip to the next.
export function readClips(source) {
  const cast = new Map(), clips = [];
  for (const row of String(source || "").replace(/\r/g, "").split("\n")) {
    const who = !clips.length && /^@([\p{L}][\p{L}\p{N}]*)\s*:\s*(\S.*)$/u.exec(row);
    const head = /^##\s+(.+)$/.exec(row);
    if (who) cast.set(who[1], who[2].trim().replace(/[.;,]$/, ""));
    else if (head) clips.push({ name: head[1].trim(), seconds: Number(/\((\d+(?:\.\d+)?)\s*s\)/.exec(head[1])?.[1]) || 0, text: "" });
    else if (clips.length) clips.at(-1).text += row + "\n";
  }
  const unknown = new Set(), used = new Set();
  for (const c of clips) {
    const met = new Set();
    c.uses = [];
    c.prompt = c.text.trim().replace(/@([\p{L}][\p{L}\p{N}]*)/gu, (all, name) => {
      if (!cast.has(name)) { unknown.add(name); return all; }
      used.add(name);
      if (met.has(name)) return name;
      met.add(name);
      c.uses.push(name);
      return `${name} (${cast.get(name)})`;
    });
  }
  const objections = [...unknown].map((n) => `@${n} is described nowhere: write "@${n}: …" above the first clip`);
  for (const n of cast.keys()) {
    if (!used.has(n)) objections.push(`@${n} is described and never seen`);
    const bare = clips.filter((c) => !c.uses.includes(n) && new RegExp(`(?<![\\p{L}@])${n}(?![\\p{L}\\p{N}])`, "u").test(c.text));
    if (bare.length) objections.push(`${n} without the @ in "${bare.map((c) => c.name).join('", "')}": there it will be somebody else`);
  }
  return { clips: clips.map(({ name, seconds, prompt, uses }) => ({ name, seconds, prompt, uses })), objections };
}

// Which clips have to be made again: what each was made with is kept next to the file, and only a clip whose own finished prompt has
// changed is named, never all that come after it. Made is { name: prompt }.
export function compareClips(clips, made) {
  const parts = (s) => s.split(/(?<=[.!?])\s+|\n+/).map((v) => v.trim()).filter(Boolean);
  const list = clips.map(({ name, prompt }) => {
    if (!Object.hasOwn(made, name)) return { name, state: "not made" };
    const [before, now] = [parts(made[name]), parts(prompt)];
    const gone = before.filter((v) => !now.includes(v)), added = now.filter((v) => !before.includes(v));
    return gone.length || added.length || before.join() !== now.join() ? { name, state: "changed", gone, added } : { name, state: "keep" };
  });
  return [...list, ...Object.keys(made).filter((n) => !clips.some((c) => c.name === n)).map((name) => ({ name, state: "gone" }))];
}
