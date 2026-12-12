import { generateSync } from "json-schema-faker";

const words =
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat".split(
    " ",
  );

export const reply = ({
  tools,
  rounds,
}: {
  tools: { name: string; schema: Record<string, unknown> }[];
  rounds: number;
}) => {
  if (tools.length > 0 && rounds < 5 && Math.random() < 0.5) {
    const tool = tools[Math.floor(Math.random() * tools.length)];
    const seed = Math.floor(Math.random() * 2 ** 32);
    const input = generateSync(tool.schema, { seed });
    return { toolCall: { name: tool.name, input } };
  }
  return {
    text: Array.from(
      { length: 10 + Math.floor(Math.random() * 40) },
      () => words[Math.floor(Math.random() * words.length)],
    ).join(" "),
  };
};
