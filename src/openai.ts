import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type {
  ChatCompletion,
  ChatCompletionChunk,
  ChatCompletionCreateParams,
} from "openai/resources/chat/completions";
import { reply } from "./reply";

export const openai = new Hono().post("/v1/chat/completions", async (c) => {
  const body = await c.req.json<ChatCompletionCreateParams>();
  const { text } = reply();
  const id = `chatcmpl-${crypto.randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  if (body.stream) {
    const chunk = {
      id,
      object: "chat.completion.chunk",
      created,
      model: body.model,
    } satisfies Omit<ChatCompletionChunk, "choices">;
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
      for (const content of text.split(/(?<= )/)) {
        await stream.writeSSE({
          data: JSON.stringify({
            ...chunk,
            choices: [
              { index: 0, delta: { content }, logprobs: null, finish_reason: null },
            ],
          } satisfies ChatCompletionChunk),
        });
      }
      await stream.writeSSE({
        data: JSON.stringify({
          ...chunk,
          choices: [
            { index: 0, delta: {}, logprobs: null, finish_reason: "stop" },
          ],
        } satisfies ChatCompletionChunk),
      });
      await stream.writeSSE({ data: "[DONE]" });
    });
  }
  const prompt_tokens = Math.ceil(JSON.stringify(body.messages).length / 4);
  const completion_tokens = text.split(" ").length;
  return c.json({
    id,
    object: "chat.completion",
    created,
    model: body.model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: text, refusal: null },
        logprobs: null,
        finish_reason: "stop",
      },
    ],
    usage: {
      prompt_tokens,
      completion_tokens,
      total_tokens: prompt_tokens + completion_tokens,
    },
  } satisfies ChatCompletion);
});
