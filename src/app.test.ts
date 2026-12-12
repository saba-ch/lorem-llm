import { createOpenAI } from "@ai-sdk/openai";
import Anthropic from "@anthropic-ai/sdk";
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
  vi.spyOn(Math, "random").mockReturnValue(0);
  const client = new Anthropic({
    apiKey: "x",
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
  vi.restoreAllMocks();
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
  vi.spyOn(Math, "random").mockReturnValue(0);
  const client = new Anthropic({
    apiKey: "x",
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
  vi.restoreAllMocks();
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
  vi.spyOn(Math, "random").mockReturnValue(0);
  const provider = createOpenAI({
    baseURL: "http://localhost/v1",
    apiKey: "x",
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
  vi.restoreAllMocks();
  expect(inputs).toHaveLength(5);
  expect(inputs[0]).toEqual({
    location: expect.any(String),
    unit: expect.stringMatching(/^(celsius|fahrenheit)$/),
    days: expect.any(Number),
  });
  expect(text).not.toBe("");
});

test("generateText calls tools five times over responses, then ends with text", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const provider = createOpenAI({
    baseURL: "http://localhost/v1",
    apiKey: "x",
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
  vi.restoreAllMocks();
  expect(inputs).toHaveLength(5);
  expect(result.text).not.toBe("");
});
