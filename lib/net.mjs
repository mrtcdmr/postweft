// No answer from a platform: no connection, a timeout, a server error or an error page instead of data. That says nothing
// about the post itself, and the request may have arrived all the same.
export const noAnswer = (e) => Boolean(e?.noAnswer) || ["TimeoutError", "AbortError", "SyntaxError"].includes(e?.name)
  || (e?.name === "TypeError" && /fetch failed|terminated/.test(e.message));
export const whyNot = (e) => e?.cause?.code || { TimeoutError: "timeout", AbortError: "timeout", SyntaxError: "an error page instead of data" }[e?.name] || e?.message || String(e);
