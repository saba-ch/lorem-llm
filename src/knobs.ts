import { createMiddleware } from "hono/factory";
import { xoroshiro128plus } from "pure-rand/generator/xoroshiro128plus";
import type { JumpableRandomGenerator } from "pure-rand/types/JumpableRandomGenerator";

export const defaults: {
  speed: number;
  length: number;
  delay: number;
  tools: number;
  errors: number;
  seed?: number;
} = {
  speed: 50,
  length: 40,
  delay: 0,
  tools: 0.5,
  errors: 0,
};

const generators = new Map<number, JumpableRandomGenerator>();

export const knobs = createMiddleware<{
  Variables: {
    knobs: Record<"speed" | "length" | "delay" | "tools" | "errors", number>;
    rng: JumpableRandomGenerator;
  };
}>(async (c, next) => {
  const speed = Number(c.req.header("x-mock-speed") ?? defaults.speed);
  const length = Number(c.req.header("x-mock-length") ?? defaults.length);
  const delay = Number(c.req.header("x-mock-delay") ?? defaults.delay);
  const tools = Number(c.req.header("x-mock-tools") ?? defaults.tools);
  const errors = Number(c.req.header("x-mock-errors") ?? defaults.errors);
  c.set("knobs", { speed, length, delay, tools, errors });
  const fixed = c.req.header("x-mock-seed") ?? defaults.seed;
  if (fixed === undefined) {
    c.set("rng", xoroshiro128plus(Math.floor(Math.random() * 2 ** 32)));
  } else {
    const seed = Number(fixed);
    const generator = generators.get(seed) ?? xoroshiro128plus(seed);
    generators.set(seed, generator);
    c.set("rng", generator.clone());
    generator.jump();
  }
  await new Promise((resolve) => setTimeout(resolve, delay));
  await next();
});
