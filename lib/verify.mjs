// Two-step pre-publish brand & claim verification gate:
//   Step A (deterministic, zero API calls): checks platform caption limits, allowed links, and configured brand guardrails.
//   Step B (optional AI check): verifies factual alignment against brand.md and approved memory lessons, proposes fixes,
//           then re-runs Step A so no revised text can violate deterministic guardrails.
import { captionProblem } from "./text.mjs";

const SCALE_RX = /(?<![\p{L}\p{N}_])((?:tens of |hundreds of )?(?:thousands|millions) of (?:users|people|members|customers|listings|orders)|(?:binlerce|on\s+binlerce|yüz\s+binlerce|milyonlarca)\s+(?:kişi|kullanıcı|üye|müşteri|ilan))(?![\p{L}\p{N}_])/iu;

export const DEFAULT_AD_SAFETY_RULES = [
  { id: "suicide", core: "suicide[\\p{L}\\p{N}_]*|self[- ]harm[\\p{L}\\p{N}_]*", severity: "critical", voiceAlternative: "mental health crisis / passing", screenMask: "self-h*rm" },
  { id: "murder", core: "murder(?:ed|ing|er|s)?|homicide[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "fatal crime / loss of life", screenMask: "m*rder" },
  { id: "execution", core: "death\\s+penalty|public\\s+executions?|capital\\s+punishment", severity: "high", voiceAlternative: "capital sentencing case", screenMask: "death p*nalty" },
  { id: "massacre", core: "massacre[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "mass casualty event", screenMask: "m*ssacre" },
  { id: "torture", core: "tortur(?:e|ed|ing)[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "abuse allegation", screenMask: "t*rture" },
  { id: "terrorism", core: "terroris[mt][\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "security incident", screenMask: "t*rrorism" },
  { id: "corpse", core: "corpses?", severity: "critical", voiceAlternative: "fatal remains / passing", screenMask: "c*rpse" },
  { id: "bombing", core: "bomb(?:ing|ings|ed)?", severity: "high", voiceAlternative: "explosive incident", screenMask: "b*mbing" },
  { id: "intihar", core: "intihar[\\p{L}\\p{N}_]*", severity: "critical", voiceAlternative: "şüpheli vefat / kapsam dışı", screenMask: "İnt*har" },
  { id: "cinayet", core: "cinayet[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "ağır ceza soruşturması / can kaybı", screenMask: "Cin*yet" },
  { id: "idam", core: "idam[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "infaz dosyası / ağır ceza hükmü", screenMask: "İd*m" },
  { id: "asilma", core: "asıl(?:ma|mak|dı|acak)[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "cezanın infazı", screenMask: "As*lma" },
  { id: "oldurme", core: "öldür(?:ül|me|dü|en)[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "hayatını kaybetti / can kaybı", screenMask: "Öl**rüldü" },
  { id: "olum", core: "ölüm[\\p{L}\\p{N}_]*|ölü", severity: "medium", voiceAlternative: "vefat / can kaybı", screenMask: "Öl*m" },
  { id: "katliam", core: "katliam[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "ağır can kaybı olayı", screenMask: "Kat*iam" },
  { id: "iskence", core: "işkence[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "kötü muamele iddiası", screenMask: "İş*ence" },
  { id: "teror", core: "terör[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "örgüt dosyası / güvenlik gündemi", screenMask: "Ter*r" },
  { id: "ceset", core: "cese[td][\\p{L}\\p{N}_]*", severity: "critical", voiceAlternative: "cenaze / kayıp bulgusu", screenMask: "Ces*t" },
  { id: "kanli", core: "kanlı[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "şiddetli / ağır olay", screenMask: "K*nlı" },
  { id: "bomba", core: "bomba[\\p{L}\\p{N}_]*", severity: "high", voiceAlternative: "patlama olayı", screenMask: "B*mba" },
];

export function checkAdSafety(text, { extraRules = [] } = {}) {
  const s = String(text || "");
  const findings = [];
  let suggestedVoice = s;
  let suggestedScreen = s;

  const rules = [
    ...DEFAULT_AD_SAFETY_RULES,
    ...(Array.isArray(extraRules) ? extraRules : []).filter((r) => r?.pattern),
  ];

  for (const rule of rules) {
    let rx;
    try {
      const pattern = rule.pattern || `(?<![\\p{L}\\p{N}_])(?:${rule.core})(?![\\p{L}\\p{N}_])`;
      rx = new RegExp(pattern, rule.flags || "giu");
    } catch {
      continue;
    }
    const matches = s.match(rx);
    if (!matches?.length) continue;
    const alt = rule.voiceAlternative || "neutral documentary phrasing";
    const mask = rule.screenMask || "***";
    findings.push({
      id: rule.id || rule.core || rule.pattern,
      severity: rule.severity || "high",
      matched: [...new Set(matches)],
      voiceAlternative: alt,
      screenMask: mask,
    });
    suggestedScreen = suggestedScreen.replace(rx, mask);
    suggestedVoice = suggestedVoice.replace(rx, `[${alt.split("/")[0].trim()}]`);
  }

  return { findings, suggestedVoice, suggestedScreen };
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hostMatches(host, allowedDomain) {
  const h = String(host || "").toLowerCase();
  const d = String(allowedDomain || "").toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return Boolean(d) && (h === d || h.endsWith("." + d));
}

export function checkGuardrails(text, { platform = "", kind = "post", allowedLinks = [], guardrails = {} } = {}) {
  const s = String(text || "");
  const issues = [];

  if (platform) {
    const capErr = captionProblem(platform, s);
    if (capErr) issues.push({ rule: "caption-limit", detail: capErr });
  }

  // Check URLs against allowedLinks when allowedLinks is explicitly provided (even if empty, only enforce if guardrails.enforceAllowedLinks !== false and allowedLinks is provided)
  if (guardrails.enforceAllowedLinks !== false && Array.isArray(allowedLinks) && allowedLinks.length > 0) {
    for (const m of s.matchAll(/https?:\/\/([^\s/)\]"'<>]+)([^\s)\]"'<>]*)/gi)) {
      const host = m[1];
      if (!allowedLinks.some((d) => hostMatches(host, d))) {
        issues.push({ rule: "foreign-link", detail: `Link host "${host}" is not in brand.allowedLinks (${allowedLinks.join(", ")}).` });
      }
    }
  }

  if (guardrails.blockExaggeratedScale) {
    const m = s.match(SCALE_RX);
    if (m) {
      issues.push({ rule: "exaggerated-scale", detail: `Unverified scale claim "${m[0]}" is blocked by brand.guardrails.blockExaggeratedScale.` });
    }
  }

  for (const phrase of Array.isArray(guardrails.forbiddenPhrases) ? guardrails.forbiddenPhrases : []) {
    const p = String(phrase || "").trim();
    if (!p) continue;
    const rx = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegex(p)}(?![\\p{L}\\p{N}_])`, "iu");
    if (rx.test(s)) {
      issues.push({ rule: "forbidden-phrase", detail: `Forbidden phrase "${p}" found in copy.` });
    }
  }

  for (const rule of Array.isArray(guardrails.customRules) ? guardrails.customRules : []) {
    if (!rule?.pattern) continue;
    if (Array.isArray(rule.exceptKinds) && rule.exceptKinds.includes(kind)) continue;
    try {
      const rx = new RegExp(rule.pattern, rule.flags || "iu");
      if (rx.test(s)) {
        issues.push({ rule: rule.id || "custom-rule", detail: rule.message || `Matched custom guardrail "${rule.id || rule.pattern}".` });
      }
    } catch { /* skip malformed regex */ }
  }

  if (guardrails.checkAdSafety) {
    const ad = checkAdSafety(s, { extraRules: guardrails.adSafetyRules || [] });
    for (const f of ad.findings) {
      issues.push({
        rule: "ad-safety",
        severity: f.severity,
        detail: `Ad-safety trigger "${f.matched.join(", ")}" (${f.severity}) — voice: "${f.voiceAlternative}" | screen: "${f.screenMask}"`,
      });
    }
  }

  return issues;
}

export async function verifyCopy(text, {
  platform = "",
  kind = "post",
  allowedLinks = [],
  guardrails = {},
  brand = "",
  language = "",
  lessons = [],
  sources = [],
  askAi = null,
} = {}) {
  const initialIssues = checkGuardrails(text, { platform, kind, allowedLinks, guardrails });
  if (!askAi) {
    return {
      status: initialIssues.length ? "reject" : "clean",
      issues: initialIssues,
      text: String(text || ""),
    };
  }

  const prompt = `You are a careful brand copy reviewer. Check the draft post below against the brand facts, approved lessons, and deterministic rule findings.
Write any revised text in ${language || "the language of the draft"}.

## Brand facts
${brand || "(not provided)"}

## Approved lessons
${lessons.length ? lessons.map((l) => `- ${l}`).join("\n") : "(none)"}

## Draft (${platform || "general"}, kind: ${kind})
${text}

## Deterministic findings
${initialIssues.length ? JSON.stringify(initialIssues) : "(none)"}

## Reference sources
${JSON.stringify(sources)}

If there are rule violations or unverified claims, revise the draft while preserving its rhythm and voice ("status": "fixed").
If the draft is fundamentally off-brand or unfixable, return "status": "reject".
If everything is accurate and clean, return "status": "clean".
Return ONLY valid JSON:
{"status":"clean|fixed|reject","issues":["..."],"text":"..."}`;

  try {
    const res = await askAi(prompt);
    const revised = String(res?.text || text).trim() || String(text || "");
    const finalIssues = checkGuardrails(revised, { platform, kind, allowedLinks, guardrails });
    if (finalIssues.length || res?.status === "reject") {
      return {
        status: "reject",
        issues: [
          ...(Array.isArray(res?.issues) ? res.issues : []),
          ...finalIssues.map((x) => x.detail),
        ],
        text: revised,
      };
    }
    return {
      status: res?.status === "fixed" ? "fixed" : "clean",
      issues: Array.isArray(res?.issues) ? res.issues : [],
      text: revised,
    };
  } catch (e) {
    return {
      status: initialIssues.length ? "reject" : "clean",
      issues: initialIssues,
      text: String(text || ""),
      warning: e.message,
    };
  }
}
