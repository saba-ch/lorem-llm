import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { ErrorObject } from "openai/resources/shared";
import type {
  ChatCompletion,
  ChatCompletionChunk,
  ChatCompletionCreateParams,
  ChatCompletionMessageToolCall,
} from "openai/resources/chat/completions";
import { knobs } from "./knobs";
import { reply } from "./reply";

export const openai = new Hono().post("/v1/chat/completions", knobs, async (c) => {
  const body = await c.req.json<ChatCompletionCreateParams>();
  const tools = body.tools ?? [];
  const functions = tools.filter((tool) => tool.type === "function");
  const rounds = body.messages.filter(
    (message) => message.role === "assistant" && message.tool_calls,
  );
  const schemas = functions.map((tool) => ({
    name: tool.function.name,
    schema: tool.function.parameters ?? { type: "object" },
  }));
  const result = reply({
    tools: schemas,
    rounds: rounds.length,
    stream: body.stream,
    knobs: c.var.knobs,
    rng: c.var.rng,
  });
  if ("status" in result) {
    if (result.status === 429) {
      return c.json(
        {
          error: {
            message: "Rate limit reached for requests",
            type: "requests",
            param: null,
            code: "rate_limit_exceeded",
          },
        } satisfies { error: ErrorObject },
        429,
      );
    }
    if (result.status === 500) {
      return c.json(
        {
          error: {
            message: "The server had an error while processing your request",
            type: "server_error",
            param: null,
            code: null,
          },
        } satisfies { error: ErrorObject },
        500,
      );
    }
  }
  const id = `chatcmpl-${crypto.randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const include_usage = body.stream_options?.include_usage;
  const chunk = {
    id,
    object: "chat.completion.chunk",
    created,
    model: body.model,
    usage: include_usage ? null : undefined,
  } satisfies Omit<ChatCompletionChunk, "choices">;
  const prompt_tokens = Math.ceil(JSON.stringify(body.messages).length / 4);
  if ("toolCall" in result) {
    const { name, input } = result.toolCall;
    const tool_call = {
      id: `call_${crypto.randomUUID()}`,
      type: "function",
      function: { name, arguments: JSON.stringify(input) },
    } satisfies ChatCompletionMessageToolCall;
    const completion_tokens = Math.ceil(tool_call.function.arguments.length / 4);
    const usage = {
      prompt_tokens,
      completion_tokens,
      total_tokens: prompt_tokens + completion_tokens,
    };
    if (body.stream) {
      return streamSSE(c, async (stream) => {
        await stream.writeSSE({
          data: JSON.stringify({
            ...chunk,
            choices: [
              {
                index: 0,
                delta: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      index: 0,
                      id: tool_call.id,
                      type: "function",
                      function: { name, arguments: "" },
                    },
                  ],
                  refusal: null,
                },
                logprobs: null,
                finish_reason: null,
              },
            ],
          } satisfies ChatCompletionChunk),
        });
        const fragments = [...tool_call.function.arguments.matchAll(/.{1,8}/gs)];
        for (const [index, [fragment]] of fragments.entries()) {
          await stream.writeSSE({
            data: JSON.stringify({
              ...chunk,
              choices: [
                {
                  index: 0,
                  delta: {
                    tool_calls: [{ index: 0, function: { arguments: fragment } }],
                  },
                  logprobs: null,
                  finish_reason: null,
                },
              ],
            } satisfies ChatCompletionChunk),
          });
          if (result.cut && index + 1 >= fragments.length / 2) return c.var.cut.abort("stream cut");
          await stream.sleep(1000 / c.var.knobs.speed);
        }
        await stream.writeSSE({
          data: JSON.stringify({
            ...chunk,
            choices: [
              { index: 0, delta: {}, logprobs: null, finish_reason: "tool_calls" },
            ],
          } satisfies ChatCompletionChunk),
        });
        if (include_usage) {
          await stream.writeSSE({
            data: JSON.stringify({
              ...chunk,
              choices: [],
              usage,
            } satisfies ChatCompletionChunk),
          });
        }
        await stream.writeSSE({ data: "[DONE]" });
      });
    }
    return c.json({
      id,
      object: "chat.completion",
      created,
      model: body.model,
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: null,
            tool_calls: [tool_call],
            refusal: null,
          },
          logprobs: null,
          finish_reason: "tool_calls",
        },
      ],
      usage,
    } satisfies ChatCompletion);
  }
  const completion_tokens = result.text.split(" ").length;
  const usage = {
    prompt_tokens,
    completion_tokens,
    total_tokens: prompt_tokens + completion_tokens,
  };
  if (body.stream) {
    return streamSSE(c, async (stream) => {
      await stream.writeSSE({
        data: JSON.stringify({
          ...chunk,
          choices: [
            {
              index: 0,
              delta: { role: "assistant", content: "", refusal: null },
              logprobs: null,
              finish_reason: null,
            },
          ],
        } satisfies ChatCompletionChunk),
      });
      const deltas = result.text.split(/(?<= )/);
      for (const [index, content] of deltas.entries()) {
        await stream.writeSSE({
          data: JSON.stringify({
            ...chunk,
            choices: [
              { index: 0, delta: { content }, logprobs: null, finish_reason: null },
            ],
          } satisfies ChatCompletionChunk),
        });
        if (result.cut && index + 1 >= deltas.length / 2) return c.var.cut.abort("stream cut");
        await stream.sleep(1000 / c.var.knobs.speed);
      }
      await stream.writeSSE({
        data: JSON.stringify({
          ...chunk,
          choices: [
            { index: 0, delta: {}, logprobs: null, finish_reason: "stop" },
          ],
        } satisfies ChatCompletionChunk),
      });
      if (include_usage) {
        await stream.writeSSE({
          data: JSON.stringify({
            ...chunk,
            choices: [],
            usage,
          } satisfies ChatCompletionChunk),
        });
      }
      await stream.writeSSE({ data: "[DONE]" });
    });
  }
  return c.json({
    id,
    object: "chat.completion",
    created,
    model: body.model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: result.text, refusal: null },
        logprobs: null,
        finish_reason: "stop",
      },
    ],
    usage,
  } satisfies ChatCompletion);
});
