import { App } from "@modelcontextprotocol/ext-apps";

async function connect() {
  const app = new App({ name: "PostWeft Studio", version: "0.1.0" });
  const credentials = new Promise(resolve => {
    function receive(result) {
      const session = result._meta?.studioSession;
      if (typeof session !== "string") return;
      app.removeEventListener("toolresult", receive);
      resolve(session);
    }
    app.addEventListener("toolresult", receive);
  });
  await app.connect();
  let timeout;
  const session = await Promise.race([credentials, new Promise((_, reject) => {
    timeout = setTimeout(() => reject(new Error("The host did not provide a Studio session.")), 10000);
  })]).finally(() => clearTimeout(timeout));
  return async (action, input) => {
    const result = await app.callServerTool({ name: "studio_ui", arguments: { session, action, input } });
    const reply = result._meta?.studioReply;
    if (result.isError || !reply) throw new Error(reply?.error ?? "Studio request failed.");
    return reply;
  };
}

window.postweftStudioConnect = connect;
