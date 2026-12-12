import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { defaults } from "./knobs";

export const config = new Hono()
  .get("/config", (c) => {
    const { speed, length, delay, tools, errors } = defaults;
    return c.json({ speed, length, delay, tools, errors });
  })
  .post("/config", async (c) => {
    const { speed, length, delay, tools, errors } = await c.req.json<Omit<typeof defaults, "seed">>();
    Object.assign(defaults, { speed, length, delay, tools, errors });
    const { port } = JSON.parse(readFileSync("lorem-llm.json", "utf8"));
    writeFileSync("lorem-llm.json", JSON.stringify({ port, speed, length, delay, tools, errors }, null, 2));
    return c.json({ speed, length, delay, tools, errors });
  })
  .use("/*", serveStatic({ root: join(import.meta.dirname, "../ui/dist") }));
