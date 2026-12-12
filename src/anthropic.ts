import type {
  Message,
  MessageCreateParams,
  RawMessageStreamEvent,
  ToolUseBlock,
} from "@anthropic-ai/sdk/resources/messages";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { reply } from "./reply";

export const anthropic = new Hono().post("/v1/messages", async (c) => {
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
  const result = reply({ tools: schemas, rounds: rounds.length });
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
  if (result.toolCall) {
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
        for (const [fragment] of partial_json.matchAll(/.{1,8}/gs)) {
          await stream.writeSSE({
            event: "content_block_delta",
            data: JSON.stringify({
              type: "content_block_delta",
              index: 0,
              delta: { type: "input_json_delta", partial_json: fragment },
            } satisfies RawMessageStreamEvent),
          });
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
      for (const text of result.text.split(/(?<= )/)) {
        await stream.writeSSE({
          event: "content_block_delta",
          data: JSON.stringify({
            type: "content_block_delta",
            index: 0,
            delta: { type: "text_delta", text },
          } satisfies RawMessageStreamEvent),
        });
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
