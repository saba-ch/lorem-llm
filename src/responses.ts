import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { ErrorObject } from "openai/resources/shared";
import type {
  Response,
  ResponseCreateParams,
  ResponseFunctionToolCall,
  ResponseOutputMessage,
  ResponseOutputText,
  ResponseStreamEvent,
} from "openai/resources/responses/responses";
import { knobs } from "./knobs";
import { reply } from "./reply";

export const responses = new Hono().post("/v1/responses", knobs, async (c) => {
  const body = await c.req.json<ResponseCreateParams>();
  const tools = body.tools ?? [];
  const functions = tools.filter((tool) => tool.type === "function");
  const schemas = functions.map((tool) => ({
    name: tool.name,
    schema: tool.parameters ?? { type: "object" },
  }));
  const input = Array.isArray(body.input) ? body.input : [];
  const rounds = input.filter((item) => item.type === "function_call");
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
  const input_tokens = Math.ceil(JSON.stringify(body.input).length / 4);
  const response = {
    id: `resp_${crypto.randomUUID()}`,
    object: "response",
    created_at: Math.floor(Date.now() / 1000),
    status: "in_progress",
    access_programs: null,
    error: null,
    incomplete_details: null,
    instructions: body.instructions ?? null,
    metadata: {},
    model: body.model!,
    output: [],
    parallel_tool_calls: true,
    temperature: 1,
    tool_choice: "auto",
    tools,
    top_p: 1,
  } satisfies Omit<Response, "output_text">;
  if ("toolCall" in result) {
    const function_call = {
      type: "function_call",
      id: `fc_${crypto.randomUUID()}`,
      call_id: `call_${crypto.randomUUID()}`,
      name: result.toolCall.name,
      arguments: JSON.stringify(result.toolCall.input),
      status: "completed",
    } satisfies ResponseFunctionToolCall;
    const output_tokens = Math.ceil(function_call.arguments.length / 4);
    const completed = {
      ...response,
      status: "completed",
      output: [function_call],
      usage: {
        input_tokens,
        input_tokens_details: { cache_write_tokens: 0, cached_tokens: 0 },
        output_tokens,
        output_tokens_details: { reasoning_tokens: 0 },
        total_tokens: input_tokens + output_tokens,
      },
    } satisfies Omit<Response, "output_text">;
    if (body.stream) {
      const fragments = [...function_call.arguments.matchAll(/.{1,8}/gs)];
      return streamSSE(c, async (stream) => {
        await stream.writeSSE({
          event: "response.created",
          data: JSON.stringify({
            type: "response.created",
            sequence_number: 0,
            response,
          }),
        });
        await stream.writeSSE({
          event: "response.in_progress",
          data: JSON.stringify({
            type: "response.in_progress",
            sequence_number: 1,
            response,
          }),
        });
        await stream.writeSSE({
          event: "response.output_item.added",
          data: JSON.stringify({
            type: "response.output_item.added",
            sequence_number: 2,
            output_index: 0,
            item: { ...function_call, arguments: "", status: "in_progress" },
          } satisfies ResponseStreamEvent),
        });
        for (const [index, [delta]] of fragments.entries()) {
          await stream.writeSSE({
            event: "response.function_call_arguments.delta",
            data: JSON.stringify({
              type: "response.function_call_arguments.delta",
              sequence_number: 3 + index,
              item_id: function_call.id,
              output_index: 0,
              delta,
            } satisfies ResponseStreamEvent),
          });
          if (result.cut && index + 1 >= fragments.length / 2) return c.var.cut.abort("stream cut");
          await stream.sleep(1000 / c.var.knobs.speed);
        }
        await stream.writeSSE({
          event: "response.function_call_arguments.done",
          data: JSON.stringify({
            type: "response.function_call_arguments.done",
            sequence_number: 3 + fragments.length,
            item_id: function_call.id,
            output_index: 0,
            arguments: function_call.arguments,
          } satisfies ResponseStreamEvent),
        });
        await stream.writeSSE({
          event: "response.output_item.done",
          data: JSON.stringify({
            type: "response.output_item.done",
            sequence_number: 4 + fragments.length,
            output_index: 0,
            item: function_call,
          } satisfies ResponseStreamEvent),
        });
        await stream.writeSSE({
          event: "response.completed",
          data: JSON.stringify({
            type: "response.completed",
            sequence_number: 5 + fragments.length,
            response: completed,
          }),
        });
      });
    }
    return c.json(completed);
  }
  const output_text = {
    type: "output_text",
    text: result.text,
    annotations: [],
  } satisfies ResponseOutputText;
  const message = {
    type: "message",
    id: `msg_${crypto.randomUUID()}`,
    role: "assistant",
    status: "completed",
    content: [output_text],
  } satisfies ResponseOutputMessage;
  const output_tokens = result.text.split(" ").length;
  const completed = {
    ...response,
    status: "completed",
    output: [message],
    usage: {
      input_tokens,
      input_tokens_details: { cache_write_tokens: 0, cached_tokens: 0 },
      output_tokens,
      output_tokens_details: { reasoning_tokens: 0 },
      total_tokens: input_tokens + output_tokens,
    },
  } satisfies Omit<Response, "output_text">;
  if (body.stream) {
    const deltas = result.text.split(/(?<= )/);
    return streamSSE(c, async (stream) => {
      await stream.writeSSE({
        event: "response.created",
        data: JSON.stringify({
          type: "response.created",
          sequence_number: 0,
          response,
        }),
      });
      await stream.writeSSE({
        event: "response.in_progress",
        data: JSON.stringify({
          type: "response.in_progress",
          sequence_number: 1,
          response,
        }),
      });
      await stream.writeSSE({
        event: "response.output_item.added",
        data: JSON.stringify({
          type: "response.output_item.added",
          sequence_number: 2,
          output_index: 0,
          item: { ...message, status: "in_progress", content: [] },
        } satisfies ResponseStreamEvent),
      });
      await stream.writeSSE({
        event: "response.content_part.added",
        data: JSON.stringify({
          type: "response.content_part.added",
          sequence_number: 3,
          item_id: message.id,
          output_index: 0,
          content_index: 0,
          part: { ...output_text, text: "" },
        } satisfies ResponseStreamEvent),
      });
      for (const [index, delta] of deltas.entries()) {
        await stream.writeSSE({
          event: "response.output_text.delta",
          data: JSON.stringify({
            type: "response.output_text.delta",
            sequence_number: 4 + index,
            item_id: message.id,
            output_index: 0,
            content_index: 0,
            delta,
            logprobs: [],
          } satisfies ResponseStreamEvent),
        });
        if (result.cut && index + 1 >= deltas.length / 2) return c.var.cut.abort("stream cut");
        await stream.sleep(1000 / c.var.knobs.speed);
      }
      await stream.writeSSE({
        event: "response.output_text.done",
        data: JSON.stringify({
          type: "response.output_text.done",
          sequence_number: 4 + deltas.length,
          item_id: message.id,
          output_index: 0,
          content_index: 0,
          text: result.text,
          logprobs: [],
        } satisfies ResponseStreamEvent),
      });
      await stream.writeSSE({
        event: "response.content_part.done",
        data: JSON.stringify({
          type: "response.content_part.done",
          sequence_number: 5 + deltas.length,
          item_id: message.id,
          output_index: 0,
          content_index: 0,
          part: output_text,
        } satisfies ResponseStreamEvent),
      });
      await stream.writeSSE({
        event: "response.output_item.done",
        data: JSON.stringify({
          type: "response.output_item.done",
          sequence_number: 6 + deltas.length,
          output_index: 0,
          item: message,
        } satisfies ResponseStreamEvent),
      });
      await stream.writeSSE({
        event: "response.completed",
        data: JSON.stringify({
          type: "response.completed",
          sequence_number: 7 + deltas.length,
          response: completed,
        }),
      });
    });
  }
  return c.json(completed);
});
