import { generateSync } from "json-schema-faker";
import { uniformFloat64 } from "pure-rand/distribution/uniformFloat64";
import { uniformInt } from "pure-rand/distribution/uniformInt";
import { xoroshiro128plus } from "pure-rand/generator/xoroshiro128plus";

const words =
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat".split(
    " ",
  );

export const reply = ({
  tools,
  rounds,
  stream,
  knobs,
}: {
  tools: { name: string; schema: Record<string, unknown> }[];
  rounds: number;
  stream?: boolean | null;
  knobs: { length: number; tools: number; errors: number; seed: number };
}):
  | { status: 429 }
  | { status: 500 }
  | { toolCall: { name: string; input: unknown }; cut: boolean }
  | { text: string; cut: boolean } => {
  const rng = xoroshiro128plus(knobs.seed);
  const fails = uniformFloat64(rng) < knobs.errors;
  if (fails) {
    const kinds = stream ? [429, 500, "cut"] : [429, 500];
    const kind = kinds[uniformInt(rng, 0, kinds.length - 1)];
    if (kind === 429) return { status: 429 };
    if (kind === 500) return { status: 500 };
  }
  if (tools.length > 0 && rounds < 5 && uniformFloat64(rng) < knobs.tools) {
    const tool = tools[uniformInt(rng, 0, tools.length - 1)];
    const seed = uniformInt(rng, 0, 2 ** 32 - 1);
    const input = generateSync(tool.schema, { seed });
    return { toolCall: { name: tool.name, input }, cut: fails };
  }
  return {
    text: Array.from(
      { length: knobs.length },
      () => words[uniformInt(rng, 0, words.length - 1)],
    ).join(" "),
    cut: fails,
  };
};
