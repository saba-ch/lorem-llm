import type {
  Message,
  MessageCreateParams,
  RawMessageStreamEvent,
  ToolUseBlock,
} from "@anthropic-ai/sdk/resources/messages";
import type { ErrorResponse } from "@anthropic-ai/sdk/resources/shared";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { knobs } from "./knobs";
import { reply } from "./reply";

export const anthropic = new Hono().post("/v1/messages", knobs, async (c) => {
  const body = await c.req.json<MessageCreateParams>();
  const tools = body.tools ?? [];
  const custom = tools.filter((tool) => "input_schema" in tool);
  const rounds = body.messages.filter(
    (message) =>
      message.role === "assistant" &&
      typeof message.content !== "string" &&
      message.content.some((block) => block.type === "tool_use"),
  );
  const schemas = custom.map((tool) => ({
    name: tool.name,
    schema: tool.input_schema,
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
          type: "error",
          error: { type: "rate_limit_error", message: "Rate limit exceeded" },
          request_id: `req_${crypto.randomUUID()}`,
        } satisfies ErrorResponse,
        429,
      );
    }
    if (result.status === 500) {
      return c.json(
        {
          type: "error",
          error: { type: "api_error", message: "Internal server error" },
          request_id: `req_${crypto.randomUUID()}`,
        } satisfies ErrorResponse,
        500,
      );
    }
  }
  const input_tokens = Math.ceil(JSON.stringify(body.messages).length / 4);
  const message = {
    id: `msg_${crypto.randomUUID()}`,
    type: "message",
    role: "assistant",
    model: body.model,
    content: [],
    container: null,
    diagnostics: null,
    stop_details: null,
    stop_reason: null,
    stop_sequence: null,
    usage: {
      cache_creation: null,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      inference_geo: null,
      input_tokens,
      output_tokens: 0,
      output_tokens_details: null,
      server_tool_use: null,
      service_tier: "standard",
      speed: null,
    },
  } satisfies Message;
  if ("toolCall" in result) {
    const { name, input } = result.toolCall;
    const tool_use = {
      type: "tool_use",
      id: `toolu_${crypto.randomUUID()}`,
      name,
      input,
      caller: { type: "direct" },
    } satisfies ToolUseBlock;
    const partial_json = JSON.stringify(input);
    const output_tokens = Math.ceil(partial_json.length / 4);
    if (body.stream) {
      return streamSSE(c, async (stream) => {
        await stream.writeSSE({
          event: "message_start",
          data: JSON.stringify({
            type: "message_start",
            message,
          } satisfies RawMessageStreamEvent),
        });
        await stream.writeSSE({
          event: "content_block_start",
          data: JSON.stringify({
            type: "content_block_start",
            index: 0,
            content_block: { ...tool_use, input: {} },
          } satisfies RawMessageStreamEvent),
        });
        const fragments = [...partial_json.matchAll(/.{1,8}/gs)];
        for (const [index, [fragment]] of fragments.entries()) {
          await stream.writeSSE({
            event: "content_block_delta",
            data: JSON.stringify({
              type: "content_block_delta",
              index: 0,
              delta: { type: "input_json_delta", partial_json: fragment },
            } satisfies RawMessageStreamEvent),
          });
          if (result.cut && index + 1 >= fragments.length / 2) return c.var.cut.abort("stream cut");
          await stream.sleep(1000 / c.var.knobs.speed);
        }
        await stream.writeSSE({
          event: "content_block_stop",
          data: JSON.stringify({
            type: "content_block_stop",
            index: 0,
          } satisfies RawMessageStreamEvent),
        });
        await stream.writeSSE({
          event: "message_delta",
          data: JSON.stringify({
            type: "message_delta",
            delta: {
              container: null,
              stop_details: null,
              stop_reason: "tool_use",
              stop_sequence: null,
            },
            usage: {
              cache_creation_input_tokens: null,
              cache_read_input_tokens: null,
              input_tokens,
              output_tokens,
              output_tokens_details: null,
              server_tool_use: null,
            },
          } satisfies RawMessageStreamEvent),
        });
        await stream.writeSSE({
          event: "message_stop",
          data: JSON.stringify({
            type: "message_stop",
          } satisfies RawMessageStreamEvent),
        });
      });
    }
    return c.json({
      ...message,
      content: [tool_use],
      stop_reason: "tool_use",
      usage: { ...message.usage, output_tokens },
    } satisfies Message);
  }
  const output_tokens = result.text.split(" ").length;
  if (body.stream) {
    return streamSSE(c, async (stream) => {
      await stream.writeSSE({
        event: "message_start",
        data: JSON.stringify({
          type: "message_start",
          message,
        } satisfies RawMessageStreamEvent),
      });
      await stream.writeSSE({
        event: "content_block_start",
        data: JSON.stringify({
          type: "content_block_start",
          index: 0,
          content_block: { type: "text", text: "", citations: null },
        } satisfies RawMessageStreamEvent),
      });
      const deltas = result.text.split(/(?<= )/);
      for (const [index, text] of deltas.entries()) {
        await stream.writeSSE({
          event: "content_block_delta",
          data: JSON.stringify({
            type: "content_block_delta",
            index: 0,
            delta: { type: "text_delta", text },
          } satisfies RawMessageStreamEvent),
        });
        if (result.cut && index + 1 >= deltas.length / 2) return c.var.cut.abort("stream cut");
        await stream.sleep(1000 / c.var.knobs.speed);
      }
      await stream.writeSSE({
        event: "content_block_stop",
        data: JSON.stringify({
          type: "content_block_stop",
          index: 0,
        } satisfies RawMessageStreamEvent),
      });
      await stream.writeSSE({
        event: "message_delta",
        data: JSON.stringify({
          type: "message_delta",
          delta: {
            container: null,
            stop_details: null,
            stop_reason: "end_turn",
            stop_sequence: null,
          },
          usage: {
            cache_creation_input_tokens: null,
            cache_read_input_tokens: null,
            input_tokens,
            output_tokens,
            output_tokens_details: null,
            server_tool_use: null,
          },
        } satisfies RawMessageStreamEvent),
      });
      await stream.writeSSE({
        event: "message_stop",
        data: JSON.stringify({
          type: "message_stop",
        } satisfies RawMessageStreamEvent),
      });
    });
  }
  return c.json({
    ...message,
    content: [{ type: "text", text: result.text, citations: null }],
    stop_reason: "end_turn",
    usage: { ...message.usage, output_tokens },
  } satisfies Message);
});
