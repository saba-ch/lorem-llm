import { createMiddleware } from "hono/factory";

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

export const knobs = createMiddleware<{
  Variables: { knobs: Record<keyof typeof defaults, number> };
}>(async (c, next) => {
  const speed = Number(c.req.header("x-mock-speed") ?? defaults.speed);
  const length = Number(c.req.header("x-mock-length") ?? defaults.length);
  const delay = Number(c.req.header("x-mock-delay") ?? defaults.delay);
  const tools = Number(c.req.header("x-mock-tools") ?? defaults.tools);
  const errors = Number(c.req.header("x-mock-errors") ?? defaults.errors);
  const random = Math.floor(Math.random() * 2 ** 32);
  const seed = Number(c.req.header("x-mock-seed") ?? defaults.seed ?? random);
  c.set("knobs", { speed, length, delay, tools, errors, seed });
  await new Promise((resolve) => setTimeout(resolve, delay));
  await next();
});
