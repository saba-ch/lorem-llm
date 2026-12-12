import { Hono } from "hono";
import { anthropic } from "./anthropic";
import { openai } from "./openai";
import { responses } from "./responses";

export const app = new Hono()
  .route("/", openai)
  .route("/", anthropic)
  .route("/", responses);
