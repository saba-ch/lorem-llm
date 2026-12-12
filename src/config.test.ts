import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import OpenAI from "openai";
import { expect, test } from "vitest";
import { app } from "./app";
import { config } from "./config";
import { defaults } from "./knobs";

test("POST /config changes the length of the next reply and saves the file", async () => {
  process.chdir(mkdtempSync(join(tmpdir(), "lorem-llm-")));
  writeFileSync("lorem-llm.json", JSON.stringify({ port: 4010, ...defaults }));
  const values = { speed: 50, length: 7, delay: 0, tools: 0.5, errors: 0 };
  await config.request("/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });
  const client = new OpenAI({
    apiKey: "x",
    fetch: async (input, init) => app.request(input, init),
  });
  const completion = await client.chat.completions.create({
    model: "lorem",
    messages: [{ role: "user", content: "Hello" }],
  });
  const response = await config.request("/config");
  defaults.length = 40;
  expect(completion.choices[0].message.content?.split(" ")).toHaveLength(7);
  expect(await response.json()).toEqual(values);
  expect(JSON.parse(readFileSync("lorem-llm.json", "utf8"))).toEqual({ port: 4010, ...values });
});
