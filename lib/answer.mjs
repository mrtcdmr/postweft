// Sends an answer through the official API of the platform.
//   { platform, to, name, mention }   to: the comment the answer belongs to
//   { platform: "instagram", dm: true, to }   to: the person
import { config } from "./config.mjs";
import { api, IG_DM_TOKEN, IG_USER, waitReady } from "./meta.mjs";
import { yt } from "./youtube.mjs";

// Below somebody else's comment only a mention tells the person that the answer is for them.
export const addressed = ({ mention, name }, text) => (mention && name ? `@${name.replace(/^@/, "")} ${text}` : text);

export async function sendAnswer(c, answer) {
  const text = addressed(c, answer);
  if (c.dm) return api("instagram", "POST", config.instagram?.messagesPath || `/${IG_USER}/messages`, {}, { recipient: { id: c.to }, message: { text } }, { token: IG_DM_TOKEN });
  if (c.platform === "youtube") return yt("POST", "/comments", { part: "snippet" }, { snippet: { parentId: c.to, textOriginal: text } });
  if (c.platform === "instagram") return api("instagram", "POST", `/${c.to}/replies`, { message: text });
  if (c.platform === "facebook") return api("facebook", "POST", `/${c.to}/comments`, {}, { message: text });
  const cont = (await api("threads", "POST", "/me/threads", { media_type: "TEXT", text, reply_to_id: c.to })).id;
  await waitReady("threads", cont, 8).catch(() => {});
  return api("threads", "POST", "/me/threads_publish", { creation_id: cont });
}
