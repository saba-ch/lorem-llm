import type { AddressInfo } from "node:net";
import { createOpenAI } from "@ai-sdk/openai";
import Anthropic from "@anthropic-ai/sdk";
import { serve } from "@hono/node-server";
import { generateText, isStepCount, streamText, tool } from "ai";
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
    defaultHeaders: { "x-mock-speed": "10000" },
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
    headers: { "x-mock-speed": "10000" },
    fetch: async (input, init) => app.request(input, init),
  });
  const result = streamText({
    model: provider.chat("lorem"),
    prompt: "Hello",
  });
  const deltas = await Array.fromAsync(result.textStream);
  const usage = await result.usage;
  expect(deltas.join("")).not.toBe("");
  expect(usage.inputTokens).toBeGreaterThan(0);
  expect(usage.outputTokens).toBeGreaterThan(0);
});

test("stream_options include_usage adds a last chunk with usage", async () => {
  const client = new OpenAI({
    apiKey: "x",
    defaultHeaders: { "x-mock-speed": "10000", "x-mock-length": "7" },
    fetch: async (input, init) => app.request(input, init),
  });
  const stream = await client.chat.completions.create({
    model: "lorem",
    messages: [{ role: "user", content: "Hello" }],
    stream: true,
    stream_options: { include_usage: true },
  });
  const chunks = await Array.fromAsync(stream);
  expect(chunks.slice(0, -1).every((chunk) => chunk.usage === null)).toBe(true);
  expect(chunks.at(-1)).toMatchObject({
    choices: [],
    usage: { prompt_tokens: expect.any(Number), completion_tokens: 7 },
  });
});

test("chat.completions.create returns a tool call", async () => {
  const client = new OpenAI({
    apiKey: "x",
    defaultHeaders: { "x-mock-tools": "1" },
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
  const provider = createOpenAI({
    baseURL: "http://localhost/v1",
    apiKey: "x",
    headers: { "x-mock-speed": "10000", "x-mock-tools": "1" },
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
  expect(inputs).toHaveLength(5);
  expect(inputs[0]).toEqual({
    location: expect.any(String),
    unit: expect.stringMatching(/^(celsius|fahrenheit)$/),
    days: expect.any(Number),
  });
  expect(text).not.toBe("");
});

test("messages.create returns text", async () => {
  const client = new Anthropic({
    apiKey: "x",
    fetch: async (input, init) => app.request(input, init),
  });
  const message = await client.messages.create({
    model: "lorem",
    max_tokens: 1024,
    messages: [{ role: "user", content: "Hello" }],
  });
  expect(message.model).toBe("lorem");
  expect(message.stop_reason).toBe("end_turn");
  expect(message.content).toEqual([
    { type: "text", text: expect.stringContaining(" "), citations: null },
  ]);
});

test("messages.stream streams text in several deltas", async () => {
  const client = new Anthropic({
    apiKey: "x",
    defaultHeaders: { "x-mock-speed": "10000" },
    fetch: async (input, init) => app.request(input, init),
  });
  const deltas: string[] = [];
  const message = await client.messages
    .stream({
      model: "lorem",
      max_tokens: 1024,
      messages: [{ role: "user", content: "Hello" }],
    })
    .on("text", (delta) => deltas.push(delta))
    .finalMessage();
  expect(deltas.length).toBeGreaterThan(1);
  expect(message.stop_reason).toBe("end_turn");
  expect(message.content).toEqual([
    { type: "text", text: deltas.join(""), citations: null },
  ]);
});

test("messages.create returns a tool_use block", async () => {
  const client = new Anthropic({
    apiKey: "x",
    defaultHeaders: { "x-mock-tools": "1" },
    fetch: async (input, init) => app.request(input, init),
  });
  const message = await client.messages.create({
    model: "lorem",
    max_tokens: 1024,
    messages: [{ role: "user", content: "What is the weather in Tbilisi?" }],
    tools: [
      {
        name: "weather",
        input_schema: {
          type: "object",
          properties: { location: { type: "string" } },
          required: ["location"],
        },
      },
    ],
  });
  expect(message.stop_reason).toBe("tool_use");
  expect(message.content).toEqual([
    {
      type: "tool_use",
      id: expect.stringMatching(/^toolu_/),
      name: "weather",
      input: { location: expect.any(String) },
      caller: { type: "direct" },
    },
  ]);
});

test("messages.stream calls tools five times, then ends with text", async () => {
  const client = new Anthropic({
    apiKey: "x",
    defaultHeaders: { "x-mock-speed": "10000", "x-mock-tools": "1" },
    fetch: async (input, init) => app.request(input, init),
  });
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: "What is the weather in Tbilisi?" },
  ];
  const inputs: unknown[] = [];
  while (true) {
    const message = await client.messages
      .stream({
        model: "lorem",
        max_tokens: 1024,
        messages,
        tools: [
          {
            name: "weather",
            input_schema: {
              type: "object",
              properties: {
                location: { type: "string" },
                unit: { type: "string", enum: ["celsius", "fahrenheit"] },
                days: { type: "integer", minimum: 1, maximum: 7 },
              },
              required: ["location", "unit", "days"],
            },
          },
        ],
      })
      .finalMessage();
    messages.push({ role: "assistant", content: message.content });
    if (message.stop_reason !== "tool_use") break;
    const tool_use = message.content.filter((block) => block.type === "tool_use");
    inputs.push(tool_use[0].input);
    messages.push({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: tool_use[0].id,
          content: "21 degrees",
        },
      ],
    });
  }
  expect(inputs).toHaveLength(5);
  expect(inputs[0]).toEqual({
    location: expect.any(String),
    unit: expect.stringMatching(/^(celsius|fahrenheit)$/),
    days: expect.any(Number),
  });
  expect(messages.at(-1)).toEqual({
    role: "assistant",
    content: [
      { type: "text", text: expect.stringContaining(" "), citations: null },
    ],
  });
});

test("responses.create returns text", async () => {
  const client = new OpenAI({
    apiKey: "x",
    fetch: async (input, init) => app.request(input, init),
  });
  const response = await client.responses.create({
    model: "lorem",
    input: "Hello",
  });
  expect(response.object).toBe("response");
  expect(response.model).toBe("lorem");
  expect(response.status).toBe("completed");
  expect(response.output_text).not.toBe("");
});

test("responses.create streams text in several deltas", async () => {
  const client = new OpenAI({
    apiKey: "x",
    defaultHeaders: { "x-mock-speed": "10000" },
    fetch: async (input, init) => app.request(input, init),
  });
  const stream = await client.responses.create({
    model: "lorem",
    input: [{ role: "user", content: "Hello" }],
    stream: true,
  });
  const events = await Array.fromAsync(stream);
  const deltas = events.filter((event) => event.type === "response.output_text.delta");
  expect(deltas.length).toBeGreaterThan(1);
  expect(events.map((event) => event.sequence_number)).toEqual([...events.keys()]);
  expect(events.at(-1)).toMatchObject({
    type: "response.completed",
    response: {
      status: "completed",
      output: [
        {
          type: "message",
          content: [
            { type: "output_text", text: deltas.map((event) => event.delta).join("") },
          ],
        },
      ],
    },
  });
});

test("streamText calls tools five times over responses, then ends with text", async () => {
  const provider = createOpenAI({
    baseURL: "http://localhost/v1",
    apiKey: "x",
    headers: { "x-mock-speed": "10000", "x-mock-tools": "1" },
    fetch: async (input, init) => app.request(input, init),
  });
  const inputs: unknown[] = [];
  const result = streamText({
    model: provider("lorem"),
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
  expect(inputs).toHaveLength(5);
  expect(inputs[0]).toEqual({
    location: expect.any(String),
    unit: expect.stringMatching(/^(celsius|fahrenheit)$/),
    days: expect.any(Number),
  });
  expect(text).not.toBe("");
});

test("generateText calls tools five times over responses, then ends with text", async () => {
  const provider = createOpenAI({
    baseURL: "http://localhost/v1",
    apiKey: "x",
    headers: { "x-mock-tools": "1" },
    fetch: async (input, init) => app.request(input, init),
  });
  const inputs: unknown[] = [];
  const result = await generateText({
    model: provider("lorem"),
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
  expect(inputs).toHaveLength(5);
  expect(result.text).not.toBe("");
});

test("one x-mock-seed gives failures and successes, and the same sequence after a restart", async () => {
  const first = new OpenAI({
    apiKey: "x",
    maxRetries: 0,
    defaultHeaders: { "x-mock-seed": "42", "x-mock-errors": "0.5" },
    fetch: async (input, init) => app.request(input, init),
  });
  const before: unknown[] = [];
  for (const _ of Array(12)) {
    const outcome = await first.chat.completions
      .create({ model: "lorem", messages: [{ role: "user", content: "Hello" }] })
      .then(
        (completion) => completion.choices[0].message.content,
        (error) => error.status,
      );
    before.push(outcome);
  }
  vi.resetModules();
  const restarted = await import("./app");
  const second = new OpenAI({
    apiKey: "x",
    maxRetries: 0,
    defaultHeaders: { "x-mock-seed": "42", "x-mock-errors": "0.5" },
    fetch: async (input, init) => restarted.app.request(input, init),
  });
  const after: unknown[] = [];
  for (const _ of Array(12)) {
    const outcome = await second.chat.completions
      .create({ model: "lorem", messages: [{ role: "user", content: "Hello" }] })
      .then(
        (completion) => completion.choices[0].message.content,
        (error) => error.status,
      );
    after.push(outcome);
  }
  const failures = before.filter((outcome) => typeof outcome === "number");
  expect(failures.length).toBeGreaterThan(0);
  expect(failures.length).toBeLessThan(12);
  const texts = before.filter((outcome) => typeof outcome === "string");
  expect(new Set(texts).size).toBe(texts.length);
  expect(after).toEqual(before);
});

test("one x-mock-seed gives a different tool call each time", async () => {
  const client = new OpenAI({
    apiKey: "x",
    defaultHeaders: { "x-mock-tools": "1", "x-mock-seed": "43" },
    fetch: async (input, init) => app.request(input, init),
  });
  const body: OpenAI.ChatCompletionCreateParamsNonStreaming = {
    model: "lorem",
    messages: [{ role: "user", content: "What is the weather in Tbilisi?" }],
    tools: [
      {
        type: "function",
        function: {
          name: "weather",
          parameters: {
            type: "object",
            properties: { location: { type: "string" }, days: { type: "integer" } },
            required: ["location", "days"],
          },
        },
      },
    ],
  };
  const first = await client.chat.completions.create(body);
  const second = await client.chat.completions.create(body);
  const [one] = first.choices[0].message.tool_calls!;
  const [two] = second.choices[0].message.tool_calls!;
  expect(one.type).toBe("function");
  expect({ ...two, id: one.id }).not.toEqual(one);
});

test("x-mock-length gives that many words", async () => {
  const client = new OpenAI({
    apiKey: "x",
    defaultHeaders: { "x-mock-length": "7" },
    fetch: async (input, init) => app.request(input, init),
  });
  const completion = await client.chat.completions.create({
    model: "lorem",
    messages: [{ role: "user", content: "Hello" }],
  });
  expect(completion.choices[0].message.content!.split(" ")).toHaveLength(7);
});

test("x-mock-tools 0 gives text when the request has tools", async () => {
  const client = new OpenAI({
    apiKey: "x",
    defaultHeaders: { "x-mock-tools": "0" },
    fetch: async (input, init) => app.request(input, init),
  });
  const completion = await client.chat.completions.create({
    model: "lorem",
    messages: [{ role: "user", content: "What is the weather in Tbilisi?" }],
    tools: [{ type: "function", function: { name: "weather" } }],
  });
  expect(completion.choices[0].finish_reason).toBe("stop");
  expect(completion.choices[0].message.content).not.toBe("");
});

test("x-mock-errors 1 fails chat.completions.create with a 429 or a 500", async () => {
  const client = new OpenAI({
    apiKey: "x",
    maxRetries: 0,
    defaultHeaders: { "x-mock-errors": "1" },
    fetch: async (input, init) => app.request(input, init),
  });
  const limited = client.chat.completions.create(
    { model: "lorem", messages: [{ role: "user", content: "Hello" }] },
    { headers: { "x-mock-seed": "2" } },
  );
  await expect(limited).rejects.toBeInstanceOf(OpenAI.RateLimitError);
  await expect(limited).rejects.toMatchObject({
    status: 429,
    type: "requests",
    code: "rate_limit_exceeded",
  });
  const failed = client.chat.completions.create(
    { model: "lorem", messages: [{ role: "user", content: "Hello" }] },
    { headers: { "x-mock-seed": "1" } },
  );
  await expect(failed).rejects.toBeInstanceOf(OpenAI.InternalServerError);
  await expect(failed).rejects.toMatchObject({ status: 500, type: "server_error" });
});

test("x-mock-errors 1 fails responses.create with a 429 or a 500", async () => {
  const client = new OpenAI({
    apiKey: "x",
    maxRetries: 0,
    defaultHeaders: { "x-mock-errors": "1" },
    fetch: async (input, init) => app.request(input, init),
  });
  const limited = client.responses.create(
    { model: "lorem", input: "Hello" },
    { headers: { "x-mock-seed": "4" } },
  );
  await expect(limited).rejects.toBeInstanceOf(OpenAI.RateLimitError);
  const failed = client.responses.create(
    { model: "lorem", input: "Hello" },
    { headers: { "x-mock-seed": "3" } },
  );
  await expect(failed).rejects.toBeInstanceOf(OpenAI.InternalServerError);
});

test("x-mock-errors 1 fails messages.create with a 429 or a 500", async () => {
  const client = new Anthropic({
    apiKey: "x",
    maxRetries: 0,
    defaultHeaders: { "x-mock-errors": "1" },
    fetch: async (input, init) => app.request(input, init),
  });
  const limited = client.messages.create(
    { model: "lorem", max_tokens: 1024, messages: [{ role: "user", content: "Hello" }] },
    { headers: { "x-mock-seed": "6" } },
  );
  await expect(limited).rejects.toBeInstanceOf(Anthropic.RateLimitError);
  await expect(limited).rejects.toMatchObject({
    status: 429,
    error: { type: "error", error: { type: "rate_limit_error" } },
  });
  const failed = client.messages.create(
    { model: "lorem", max_tokens: 1024, messages: [{ role: "user", content: "Hello" }] },
    { headers: { "x-mock-seed": "5" } },
  );
  await expect(failed).rejects.toBeInstanceOf(Anthropic.InternalServerError);
  await expect(failed).rejects.toMatchObject({
    status: 500,
    error: { type: "error", error: { type: "api_error" } },
  });
});

test("x-mock-errors 1 breaks the connection of a stream halfway", async () => {
  const listening = Promise.withResolvers<AddressInfo>();
  const server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, listening.resolve);
  const { port } = await listening.promise;
  const client = new OpenAI({
    baseURL: `http://127.0.0.1:${port}/v1`,
    apiKey: "x",
    maxRetries: 0,
    defaultHeaders: {
      "x-mock-errors": "1",
      "x-mock-seed": "10",
      "x-mock-length": "10",
      "x-mock-speed": "10000",
    },
  });
  const stream = await client.chat.completions.create({
    model: "lorem",
    messages: [{ role: "user", content: "Hello" }],
    stream: true,
  });
  await expect(Array.fromAsync(stream)).rejects.toThrow("terminated");
  server.close();
});

test("x-mock-delay waits before the response", async () => {
  const client = new OpenAI({
    apiKey: "x",
    defaultHeaders: { "x-mock-delay": "100" },
    fetch: async (input, init) => app.request(input, init),
  });
  const start = performance.now();
  await client.chat.completions.create({
    model: "lorem",
    messages: [{ role: "user", content: "Hello" }],
  });
  expect(performance.now() - start).toBeGreaterThanOrEqual(99);
});

test("x-mock-speed paces a stream", async () => {
  const client = new OpenAI({
    apiKey: "x",
    defaultHeaders: { "x-mock-length": "10", "x-mock-speed": "50" },
    fetch: async (input, init) => app.request(input, init),
  });
  const start = performance.now();
  const stream = await client.chat.completions.create({
    model: "lorem",
    messages: [{ role: "user", content: "Hello" }],
    stream: true,
  });
  await Array.fromAsync(stream);
  expect(performance.now() - start).toBeGreaterThanOrEqual(190);
});
