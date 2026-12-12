# lorem-llm

Lorem ipsum for LLMs: a mock endpoint that speaks the OpenAI and Anthropic wire formats and answers with random filler text, or with tool calls when the request has tools.
Clients, UIs and agent loops can be built and tested against it with no model, no key and no cost.

## Run

```sh
npx lorem-llm
```

It listens on `http://localhost:4010` and serves `POST /v1/chat/completions`, `POST /v1/responses` and `POST /v1/messages`, each with and without streaming. Any API key and any model name work; the model name comes back in the reply. It needs Node 22.12 or newer.

## Clients

OpenAI SDK:

```ts
import OpenAI from "openai";

const client = new OpenAI({ baseURL: "http://localhost:4010/v1", apiKey: "x" });
const completion = await client.chat.completions.create({
  model: "lorem",
  messages: [{ role: "user", content: "Hello" }],
});
```

Anthropic SDK:

```ts
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ baseURL: "http://localhost:4010", apiKey: "x" });
const message = await client.messages.create({
  model: "lorem",
  max_tokens: 1024,
  messages: [{ role: "user", content: "Hello" }],
});
```

AI SDK:

```ts
import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";

const provider = createOpenAI({ baseURL: "http://localhost:4010/v1", apiKey: "x" });
const result = streamText({ model: provider("lorem"), prompt: "Hello" });
```

## Replies

A reply is filler text. When the request has tools, a reply is sometimes a call to one of them instead, with an input that is valid against the tool's schema. After five tool rounds in the messages the reply is always text, so an agent loop ends.

## Knobs

Each knob is a request header, a flag of the command, a field of the config file and a slider on the page. A header wins over a flag, a flag over the config file, the config file over the default.

| Header | Flag | Config field | Default | What it does |
| --- | --- | --- | --- | --- |
| `x-mock-speed` | `--speed` | `speed` | `50` | Tokens per second of a streamed reply |
| `x-mock-length` | `--length` | `length` | `40` | Words in a text reply |
| `x-mock-delay` | `--delay` | `delay` | `0` | Milliseconds before the reply starts |
| `x-mock-tools` | `--tools` | `tools` | `0.5` | How often, from 0 to 1, a reply is a tool call when the request has tools |
| `x-mock-errors` | `--errors` | `errors` | `0` | How often, from 0 to 1, a request fails: a 429, a 500 or a stream cut halfway |
| `x-mock-seed` | `--seed` | none | none | The same seed gives the same reply |

```sh
npx lorem-llm --length 200 --errors 0.2
```

```ts
const client = new OpenAI({
  baseURL: "http://localhost:4010/v1",
  apiKey: "x",
  defaultHeaders: { "x-mock-delay": "2000" },
});
```

## Config file

On start the command reads `lorem-llm.json` from the folder it is started in, and writes it with the defaults if it is missing:

```json
{
  "port": 4010,
  "speed": 50,
  "length": 40,
  "delay": 0,
  "tools": 0.5,
  "errors": 0
}
```

`port` is the port the server listens on. The other fields are the knobs above; the seed is not in the file. A field left out keeps its default. A flag is not written to the file. Moving a slider on the page saves the values in use, including any set by a flag.

## Page

The server has a page at `http://localhost:4010/` with a slider for each of `speed`, `length`, `delay`, `tools` and `errors`. Moving a slider changes the next reply and saves the five values to `lorem-llm.json`.

## Development

```sh
pnpm install
pnpm build     # the page into ui/dist and the command into dist/cli.js
pnpm start     # the server from source, with tsx
pnpm test
```

## Licence

Apache-2.0
