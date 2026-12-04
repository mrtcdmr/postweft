// Two-step pre-publish brand & claim verification gate:
//   Step A (deterministic, zero API calls): checks platform caption limits, allowed links, and configured brand guardrails.
//   Step B (optional AI check): verifies factual alignment against brand.md and approved memory lessons, proposes fixes,
//           then re-runs Step A so no revised text can violate deterministic guardrails.
import { captionProblem } from "./text.mjs";

const SCALE_RX = /(?<![\p{L}\p{N}_])((?:tens of |hundreds of )?(?:thousands|millions) of (?:users|people|members|customers|listings|orders)|(?:binlerce|on\s+binlerce|yüz\s+binlerce|milyonlarca)\s+(?:kişi|kullanıcı|üye|müşteri|ilan))(?![\p{L}\p{N}_])/iu;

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
