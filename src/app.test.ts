import { createOpenAI } from "@ai-sdk/openai";
import { isStepCount, streamText, tool } from "ai";
import OpenAI from "openai";
import { expect, test, vi } from "vitest";
import { z } from "zod";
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

test("chat.completions.create returns a tool call", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const client = new OpenAI({
    apiKey: "x",
    fetch: async (input, init) => app.request(input, init),
  });
  const completion = await client.chat.completions.create({
    model: "lorem",
    messages: [{ role: "user", content: "What is the weather in Tbilisi?" }],
    tools: [
      {
        type: "function",
        function: {
          name: "weather",
          parameters: {
            type: "object",
            properties: { location: { type: "string" } },
            required: ["location"],
          },
        },
      },
    ],
  });
  vi.restoreAllMocks();
  expect(completion.choices[0].finish_reason).toBe("tool_calls");
  expect(completion.choices[0].message.tool_calls).toEqual([
    {
      id: expect.stringMatching(/^call_/),
      type: "function",
      function: { name: "weather", arguments: expect.stringContaining("location") },
    },
  ]);
});

test("streamText calls tools five times, then ends with text", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const provider = createOpenAI({
    baseURL: "http://localhost/v1",
    apiKey: "x",
    fetch: async (input, init) => app.request(input, init),
  });
  const inputs: unknown[] = [];
  const result = streamText({
    model: provider.chat("lorem"),
    tools: {
      weather: tool({
        description: "Get the weather in a location",
        inputSchema: z.object({
          location: z.string(),
          unit: z.enum(["celsius", "fahrenheit"]),
          days: z.number().int().min(1).max(7),
        }),
        execute: async (input) => {
          inputs.push(input);
          return { temperature: 21 };
        },
      }),
    },
    stopWhen: isStepCount(20),
    prompt: "What is the weather in Tbilisi?",
  });
  const text = await result.text;
  vi.restoreAllMocks();
  expect(inputs).toHaveLength(5);
  expect(inputs[0]).toEqual({
    location: expect.any(String),
    unit: expect.stringMatching(/^(celsius|fahrenheit)$/),
    days: expect.any(Number),
  });
  expect(text).not.toBe("");
});
