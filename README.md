# lorem-llm

Lorem ipsum for LLMs: a mock endpoint that speaks the OpenAI and Anthropic wire formats and answers with random filler text, or with tool calls when the request has tools, so clients and agent loops can be built and tested with no model, no key and no cost.

## Knobs

Each knob is a request header and a flag of the command. A flag sets the default for every request; a header overrides it for that request.

| Header | Flag | Default | What it does |
| --- | --- | --- | --- |
| `x-mock-speed` | `--speed` | `50` | Tokens per second of a streamed reply |
| `x-mock-length` | `--length` | `40` | Words in a text reply |
| `x-mock-delay` | `--delay` | `0` | Milliseconds before the reply starts |
| `x-mock-tools` | `--tools` | `0.5` | How often, from 0 to 1, a reply is a tool call when the request has tools |
| `x-mock-errors` | `--errors` | `0` | How often, from 0 to 1, a request fails: a 429, a 500 or a stream cut halfway |
| `x-mock-seed` | `--seed` | none | The same seed gives the same reply |

After five tool rounds in the messages the reply is always text, so an agent loop ends.
