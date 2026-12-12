import { parseArgs } from "node:util";
import { serve } from "@hono/node-server";
import { app } from "./app";
import { defaults } from "./knobs";

const { values } = parseArgs({
  options: {
    speed: { type: "string" },
    length: { type: "string" },
    delay: { type: "string" },
    tools: { type: "string" },
    errors: { type: "string" },
    seed: { type: "string" },
  },
});
if (values.speed) defaults.speed = Number(values.speed);
if (values.length) defaults.length = Number(values.length);
if (values.delay) defaults.delay = Number(values.delay);
if (values.tools) defaults.tools = Number(values.tools);
if (values.errors) defaults.errors = Number(values.errors);
if (values.seed) defaults.seed = Number(values.seed);

serve({ fetch: app.fetch, port: 4010, hostname: "127.0.0.1" }, (info) => {
  console.log(`Listening on http://localhost:${info.port}`);
});
