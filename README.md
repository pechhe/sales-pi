<div align="center">

<img src="public/logo.svg" alt="Qualify" width="200" />

<br/>
<br/>

**Qualify (pi fork)** — lead research & qualification powered by the [pi](https://github.com/earendil-works/pi-mono) agent harness.

Fork of [chaitanyya/sales](https://github.com/chaitanyya/sales), rewired to spawn `pi` instead of Claude Code.

</div>

## Quick Start

```bash
# Prerequisites: Bun, Rust, and the pi CLI
git clone https://github.com/pechhe/sales-pi.git
cd sales-pi
bun install
bun run tauri:dev
```

Requires:

- [Bun](https://bun.sh)
- [Rust](https://rustup.rs)
- [pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent) agent harness on your `PATH`

  ```bash
  npm install -g @earendil-works/pi-coding-agent
  # or: bun add -g @earendil-works/pi-coding-agent
  ```

- Provider credentials for the model you pick (Anthropic / OpenAI / Google / etc. — whatever pi is configured with via `~/.pi/agent` or env vars)

Optional override if `pi` isn't on PATH:

```bash
export PI_PATH=/path/to/pi
```

## What changed vs upstream

| Area | Upstream (Claude Code) | This fork (pi) |
| --- | --- | --- |
| Job runner | `claude -p --output-format stream-json --dangerously-skip-permissions` | `pi --mode json -p --no-session --tools …` |
| Stream format | Claude Code `stream-json` | pi `AgentSessionEvent` JSONL (`session`, `message_update`, `tool_execution_*`, …) |
| Models | Claude-only list | Claude + OpenAI/Google ids accepted by pi |
| Browser toggle | Claude `--chrome` | Enables pi browser tools (`browser_*` / `agent_browser`) |
| Session id | Claude `system/init.session_id` | pi `session.id` header |

The product UX (leads, people, scoring, stream panel, SQLite) is unchanged.

## What it does

Qualify takes a list of companies and does the tedious research work for you:

- **Deep company research** — company info, business model, products/services, employee count, funding, and more
- **AI-powered scoring** — scores leads against your custom criteria
- **Contact discovery** — finds relevant people at each company
- **Real-time streaming** — watch research happen live as pi investigates each lead

## Lead Scoring

Define your ideal customer profile and let Qualify score every lead automatically:

- Required characteristics (industry, size, location)
- Demand signifiers (technology adoption, recent changes)
- Growth signals (funding, hiring, expansion)
- Urgency indicators (contract renewals, pain points)

Each lead gets a score from 0–100 with detailed reasoning you can review.

## Build for Production

```bash
bun run tauri:build
```

## License

MIT — same as upstream. This is an independent fork; not affiliated with the original authors.
