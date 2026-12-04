// Audits Instagram Graph API token scopes and feature readiness (official Meta Graph API only).
export const RECOMMENDED_IG_PERMISSIONS = [
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_comments",
  "instagram_manage_insights",
  "instagram_manage_messages",
  "pages_show_list",
  "pages_read_engagement",
];

export async function auditInstagramPermissions({
  token,
  dmToken = "",
  igUserId = "",
  apiBase = "https://graph.facebook.com/v23.0",
  probeUsername = "",
  fetchFn = fetch,
} = {}) {
  if (!token) throw new Error("INSTAGRAM_TOKEN is missing in .env");
  const base = apiBase.replace(/\/$/, "");
  const headers = { Authorization: "Bearer " + token };

  const pr = await fetchFn(`${base}/me/permissions`, { headers, signal: AbortSignal.timeout(15000) });
  const pj = await pr.json();
  if (!pr.ok || pj.error) {
    throw new Error(pj.error?.message || `Could not read permissions (HTTP ${pr.status})`);
  }
  const granted = (pj.data || []).filter((x) => x.status === "granted").map((x) => x.permission);
  const missing = RECOMMENDED_IG_PERMISSIONS.filter((p) => !granted.includes(p));

  let username = String(probeUsername || "").replace(/^@/, "").trim();
  if (!username && igUserId) {
    try {
      const ur = await fetchFn(`${base}/${igUserId}?fields=username`, { headers, signal: AbortSignal.timeout(15000) });
      const uj = await ur.json();
      if (ur.ok && uj?.username) username = uj.username;
    } catch { /* optional */ }
  }

  let businessDiscovery = false;
  if (igUserId && username) {
    try {
      const fields = encodeURIComponent(`business_discovery.username(${username}){username}`);
      const br = await fetchFn(`${base}/${igUserId}?fields=${fields}`, { headers, signal: AbortSignal.timeout(15000) });
      const bj = await br.json();
      businessDiscovery = Boolean(br.ok && bj?.business_discovery?.username);
    } catch {
      businessDiscovery = false;
    }
  }

  let dmTokenGranted = null;
  if (dmToken && dmToken !== token) {
    try {
      const dr = await fetchFn(`${base}/me/permissions`, {
        headers: { Authorization: "Bearer " + dmToken },
        signal: AbortSignal.timeout(15000),
      });
      const dj = await dr.json();
      if (dr.ok && !dj.error) {
        dmTokenGranted = (dj.data || []).filter((x) => x.status === "granted").map((x) => x.permission);
      }
    } catch {
      dmTokenGranted = [];
    }
  }

  const effectiveDmScopes = dmTokenGranted || granted;
  const messaging = effectiveDmScopes.includes("instagram_manage_messages")
    || effectiveDmScopes.includes("instagram_business_manage_messages");

  return {
    username,
    granted,
    missing,
    insights: granted.includes("instagram_manage_insights"),
    businessDiscovery,
    messaging,
    separateDmToken: Boolean(dmToken && dmToken !== token),
    dmTokenGranted,
  };
}
