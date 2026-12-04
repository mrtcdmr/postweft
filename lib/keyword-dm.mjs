// Keyword-triggered Instagram Private Reply DM (official Meta Private Replies API only).
// When a commenter replies with a configured keyword (e.g. "GUIDE" on a post saying "Comment GUIDE"),
// sends a private reply via POST /{ig-user-id}/messages with recipient: { comment_id } and posts a short public reply.
// Prevents duplicate DMs to the same commenter within cooldownDays (default 7 days).
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { HOME } from "./data-home.mjs";

export const KEYWORD_DM_RULES_FILE = join(HOME, "keyword-dm-rules.json");
export const KEYWORD_DM_STATE_FILE = join(HOME, "state/keyword-dm.json");
const DAY_MS = 86_400_000;
const DEFAULT_CTA_RX = /(?<![\p{L}\p{N}_])(comment|dm|message|reply|yorum|yoruma|mesaj)(?![\p{L}\p{N}_])/iu;

export function normWords(text, locale) {
  const s = locale ? String(text || "").toLocaleLowerCase(locale) : String(text || "").toLocaleLowerCase();
  return s
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function containsKeyword(text, keywords, locale) {
  const norm = normWords(text, locale);
  if (!norm) return false;
  const words = norm.split(" ");
  return (Array.isArray(keywords) ? keywords : []).some((kw) => {
    const nk = normWords(kw, locale);
    if (!nk) return false;
    if (nk.includes(" ")) return ` ${norm} `.includes(` ${nk} `);
    return words.includes(nk);
  });
}

export function matchKeywordRule(commentText, postCaption, rules = [], { locale } = {}) {
  const normComment = normWords(commentText, locale);
  if (!normComment) return null;
  const wordCount = normComment.split(" ").filter(Boolean).length;
  const normPost = normWords(postCaption, locale);
  const hasCta = DEFAULT_CTA_RX.test(normPost);

  for (const rule of Array.isArray(rules) ? rules : []) {
    if (!rule || rule.enabled === false) continue;
    if (!rule.name || !rule.dm) continue;
    if (!containsKeyword(normComment, rule.keywords, locale)) continue;
    if (rule.requirePostTrigger !== false) {
      const postTriggered = hasCta && containsKeyword(normPost, rule.keywords, locale);
      const shortRequest = wordCount <= (Number(rule.shortCommentMaxWords) || 2);
      if (!postTriggered && !shortRequest) continue;
    }
    return rule;
  }
  return null;
}

export function isOnCooldown(state, ruleName, userKey, { now = Date.now(), cooldownDays = 7 } = {}) {
  const key = `${ruleName}:${String(userKey || "").toLowerCase()}`;
  const last = state?.sent?.[key];
  return Number.isFinite(last) && now - last < cooldownDays * DAY_MS;
}

export function markCooldown(state, ruleName, userKey, now = Date.now()) {
  state.sent ||= {};
  const key = `${ruleName}:${String(userKey || "").toLowerCase()}`;
  state.sent[key] = now;
  return state;
}

export function readKeywordRules(file = KEYWORD_DM_RULES_FILE) {
  if (!existsSync(file)) return [];
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function readKeywordState(file = KEYWORD_DM_STATE_FILE) {
  if (!existsSync(file)) return { sent: {} };
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    return { sent: data?.sent && typeof data.sent === "object" ? data.sent : {} };
  } catch {
    return { sent: {} };
  }
}

export function writeKeywordState(state, file = KEYWORD_DM_STATE_FILE) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file);
}

// Send an official Instagram Private Reply DM to a comment via Graph API.
export async function sendPrivateReply({
  igUserId,
  commentId,
  message,
  token,
  apiBase = "https://graph.facebook.com/v23.0",
  messagesPath = "",
  fetchFn = fetch,
} = {}) {
  if (!token || !igUserId || !commentId) {
    throw new Error("Missing token, igUserId, or commentId for Instagram Private Reply.");
  }
  const base = apiBase.replace(/\/$/, "");
  const path = messagesPath || `/${igUserId}/messages`;
  const r = await fetchFn(`${base}${path}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      recipient: { comment_id: String(commentId) },
      message: { text: String(message) },
    }),
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json();
  if (r.ok && !j.error && (j.message_id || j.recipient_id)) {
    return { ok: true, id: j.message_id || "" };
  }
  throw new Error(j.error?.message || `Instagram Private Reply failed (HTTP ${r.status})`);
}
