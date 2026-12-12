# lorem-llm

Lorem ipsum for LLMs: a local server that speaks the OpenAI and Anthropic APIs and replies with filler text, or with a tool call when the request has tools.
Build and test clients, UIs and agent loops against it with no model, no key and no cost.

```ts
import OpenAI from "openai";

const client = new OpenAI({ baseURL: "http://localhost:4010/v1", apiKey: "x" });
const stream = await client.chat.completions.create({
  model: "lorem",
  messages: [{ role: "user", content: "Hello" }],
  stream: true,
});
for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0].delta.content ?? "");
}
```

```text
enim laboris do nisi amet ullamco nostrud consectetur quis labore dolore minim dolore lorem commodo ipsum ...
```

## Run

From a clone, with Node 22.12 or newer and pnpm:

```sh
git clone https://github.com/saba-ch/lorem-llm
pnpm --dir lorem-llm install
pnpm --dir lorem-llm build
node lorem-llm/dist/cli.js
```

```text
Listening on http://localhost:4010
```

The server keeps its [config file](#config-file), `lorem-llm.json`, in the folder you start it from.

## Endpoints

- `POST /v1/chat/completions`: OpenAI Chat Completions
- `POST /v1/responses`: OpenAI Responses
- `POST /v1/messages`: Anthropic Messages

Any API key and any model name work; the model name comes back in the reply. Streaming works on all three.

OpenAI SDK:

```ts
import OpenAI from "openai";

const client = new OpenAI({ baseURL: "http://localhost:4010/v1", apiKey: "x" });

const completion = await client.chat.completions.create({
  model: "lorem",
  messages: [{ role: "user", content: "Hello" }],
});
console.log(completion.choices[0].message.content);

const response = await client.responses.create({ model: "lorem", input: "Hello" });
console.log(response.output_text);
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
console.log(message.content);
```

AI SDK:

```ts
import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";

const provider = createOpenAI({ baseURL: "http://localhost:4010/v1", apiKey: "x" });
const result = streamText({ model: provider("lorem"), prompt: "Hello" });
for await (const text of result.textStream) {
  process.stdout.write(text);
}
```

curl:

```sh
curl http://localhost:4010/v1/messages -H "content-type: application/json" -d '{"model": "lorem", "max_tokens": 1024, "messages": [{"role": "user", "content": "Hello"}]}'
```

## Replies

A reply is filler text. When the request has tools, a reply is sometimes a call to one of them instead, with arguments generated from the tool's JSON schema. After five tool rounds in the messages the reply is always text, so an agent loop ends.

A stream carries `usage` where each API does; Chat Completions sends it, as a last chunk before `[DONE]`, when the request sets `stream_options: { include_usage: true }`.

## Knobs

Five knobs shape the replies. Each one is a request header, a command-line flag, a field of the config file and a slider on the page.

| Header | Flag | Config field | Default | What it does |
| --- | --- | --- | --- | --- |
| `x-mock-speed` | `--speed` | `speed` | `50` | Tokens per second of a streamed reply |
| `x-mock-length` | `--length` | `length` | `40` | Words in a text reply |
| `x-mock-delay` | `--delay` | `delay` | `0` | Milliseconds before the reply starts |
| `x-mock-tools` | `--tools` | `tools` | `0.5` | How often, from 0 to 1, a reply is a tool call when the request has tools |
| `x-mock-errors` | `--errors` | `errors` | `0` | How often, from 0 to 1, a request fails: a 429, a 500 or a stream whose connection breaks about halfway |

A request header wins over a flag, a flag over the config file, the config file over the default.

There is also a seed, as the header `x-mock-seed` and the flag `--seed` only: each seed has one sequence of replies per server start, and each request with that seed, on any endpoint, gets the next reply of the sequence. So a run of requests repeats after a restart, the requests within a run differ, and `tools` and `errors` stay frequencies.

For every request of a client, or for one request:

```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://localhost:4010/v1",
  apiKey: "x",
  defaultHeaders: { "x-mock-delay": "2000" },
});
const completion = await client.chat.completions.create(
  { model: "lorem", messages: [{ role: "user", content: "Hello" }] },
  { headers: { "x-mock-length": "5", "x-mock-seed": "42" } },
);
console.log(completion.choices[0].message.content);
```

For every request to the server:

```sh
node lorem-llm/dist/cli.js --length 200 --errors 0.2
```

## Config file

On start the server reads `lorem-llm.json` from the folder it is started in, and writes it with the defaults if it is missing:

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

`port` is the port the server listens on; the other fields are the five knobs. A field left out keeps its default. A flag is not written to the file; moving a slider on the page saves the five values in use, including any set by a flag.

## Page

The server has a page at `http://localhost:4010/` with a slider for each knob. Moving a slider changes the next reply and saves the five values to `lorem-llm.json`.

<img src="docs/page.png" width="560" alt="The page: a slider each for speed, length, delay, tools and errors, at their defaults">

## Development

```sh
pnpm install
pnpm test
pnpm exec tsc --noEmit
pnpm build
```

## Licence

Apache 2.0, see [LICENSE](LICENSE).
