import { Hono } from "hono";
import { openai } from "./openai";

export const app = new Hono().route("/", openai);
