import OpenAI from "openai";
import { expect, test } from "vitest";
import { app } from "./app";

test("chat.completions.create returns text", async () => {
  const client = new OpenAI({
    apiKey: "x",
    fetch: async (input, init) => app.request(input, init),
  });
  const completion = await client.chat.completions.create({
    model: "lorem",
    messages: [{ role: "user", content: "Hello" }],
  });
  expect(completion.object).toBe("chat.completion");
  expect(completion.choices[0].message.content).not.toBe("");
});
