import { App } from "@modelcontextprotocol/ext-apps";

async function connect(session) {
  const app = new App({ name: "PostWeft Studio", version: "0.1.0" });
  await app.connect();
  return async (action, input) => {
    const result = await app.callServerTool({ name: "studio_ui", arguments: { session, action, input } });
    const reply = result.structuredContent;
    if (result.isError || !reply) throw new Error(reply?.error ?? "Studio request failed.");
    return reply;
  };
}

window.postweftStudioConnect = connect;
