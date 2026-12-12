import { serve } from "@hono/node-server";
import { app } from "./app";

serve({ fetch: app.fetch, port: 4010, hostname: "127.0.0.1" }, (info) => {
  console.log(`Listening on http://localhost:${info.port}`);
});
