import { parseArgs } from "node:util";
import { serve } from "@hono/node-server";
import { app } from "./app";
import { defaults } from "./knobs";

const { values } = parseArgs({
  options: {
    speed: { type: "string", default: String(defaults.speed) },
    length: { type: "string", default: String(defaults.length) },
    delay: { type: "string", default: String(defaults.delay) },
    tools: { type: "string", default: String(defaults.tools) },
    errors: { type: "string", default: String(defaults.errors) },
    seed: { type: "string" },
  },
});
defaults.speed = Number(values.speed);
defaults.length = Number(values.length);
defaults.delay = Number(values.delay);
defaults.tools = Number(values.tools);
defaults.errors = Number(values.errors);
if (values.seed) defaults.seed = Number(values.seed);

serve({ fetch: app.fetch, port: 4010, hostname: "127.0.0.1" }, (info) => {
  console.log(`Listening on http://localhost:${info.port}`);
});
