import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { app } from "./app";
import { config } from "./config";
import { defaults } from "./knobs";

if (!existsSync("lorem-llm.json")) {
  writeFileSync("lorem-llm.json", JSON.stringify({ port: 4010, ...defaults }, null, 2));
}
const { port = 4010, ...fields } = JSON.parse(readFileSync("lorem-llm.json", "utf8"));
Object.assign(defaults, fields);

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

const server = new Hono().route("/", app).route("/", config);
serve({ fetch: server.fetch, port, hostname: "127.0.0.1" }, (info) => {
  console.log(`Listening on http://localhost:${info.port}`);
});
