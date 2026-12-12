# lorem-llm

Lorem ipsum for LLMs: a mock endpoint that speaks the OpenAI and Anthropic wire formats and answers with random filler text, or with tool calls when the request has tools, so clients and agent loops can be built and tested with no model, no key and no cost.

## Knobs

Each knob is a request header, a flag of the command, a field of the config file and a slider on the page. A header wins over a flag, a flag over the config file, the config file over the default.

| Header | Flag | Default | What it does |
| --- | --- | --- | --- |
| `x-mock-speed` | `--speed` | `50` | Tokens per second of a streamed reply |
| `x-mock-length` | `--length` | `40` | Words in a text reply |
| `x-mock-delay` | `--delay` | `0` | Milliseconds before the reply starts |
| `x-mock-tools` | `--tools` | `0.5` | How often, from 0 to 1, a reply is a tool call when the request has tools |
| `x-mock-errors` | `--errors` | `0` | How often, from 0 to 1, a request fails: a 429, a 500 or a stream cut halfway |
| `x-mock-seed` | `--seed` | none | The same seed gives the same reply |

After five tool rounds in the messages the reply is always text, so an agent loop ends.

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

From a checkout, build the page once with `pnpm build` before `pnpm start`.
