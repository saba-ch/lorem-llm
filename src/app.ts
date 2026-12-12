import { Hono } from "hono";
import { anthropic } from "./anthropic";
import { openai } from "./openai";

export const app = new Hono().route("/", openai).route("/", anthropic);
