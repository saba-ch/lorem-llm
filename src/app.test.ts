import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";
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

test("chat.completions.create streams text in several chunks", async () => {
  const client = new OpenAI({
    apiKey: "x",
    fetch: async (input, init) => app.request(input, init),
  });
  const stream = await client.chat.completions.create({
    model: "lorem",
    messages: [{ role: "user", content: "Hello" }],
    stream: true,
  });
  const chunks = await Array.fromAsync(stream);
  expect(chunks.length).toBeGreaterThan(1);
  expect(chunks.map((chunk) => chunk.choices[0].delta.content).join("")).not.toBe("");
});

test("streamText streams text", async () => {
  const provider = createOpenAI({
    baseURL: "http://localhost/v1",
    apiKey: "x",
    fetch: async (input, init) => app.request(input, init),
  });
  const result = streamText({
    model: provider.chat("lorem"),
    prompt: "Hello",
  });
  const deltas = await Array.fromAsync(result.textStream);
  expect(deltas.join("")).not.toBe("");
});
