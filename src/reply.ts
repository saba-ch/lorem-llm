import { generateSync } from "json-schema-faker";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

const words =
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat".split(
    " ",
  );

export const reply = ({
  messages,
  tools = [],
}: {
  messages: ChatCompletionMessageParam[];
  tools?: ChatCompletionTool[];
}) => {
  const functions = tools.filter((tool) => tool.type === "function");
  const rounds = messages.filter(
    (message) => message.role === "assistant" && message.tool_calls,
  );
  if (functions.length > 0 && rounds.length < 5 && Math.random() < 0.5) {
    const tool = functions[Math.floor(Math.random() * functions.length)];
    return {
      toolCalls: [
        {
          name: tool.function.name,
          input: generateSync(tool.function.parameters ?? { type: "object" }, {
            seed: Math.floor(Math.random() * 2 ** 32),
          }),
        },
      ],
    };
  }
  return {
    text: Array.from(
      { length: 10 + Math.floor(Math.random() * 40) },
      () => words[Math.floor(Math.random() * words.length)],
    ).join(" "),
  };
};
