# AGENTS.md

Guidance for agents working on this repository.

## Build & Development Commands

```bash
# Development (starts Vite + Tauri with hot reload)
bun run tauri:dev

# Build production app
bun run tauri:build

# Frontend only (Vite dev server on localhost:3000)
bun run dev

# Lint and format
bun run lint
bun run lint:fix
bun run format
bun run format:check

# Tests
bun test

# Type check
tsc -b
```

## Architecture Overview

Qualify is a **Tauri 2 desktop application** for B2B lead research and qualification. It uses the **pi agent harness** (`@earendil-works/pi-coding-agent`) as the AI backend for company/person research, scoring, and conversation generation.

### Tech Stack

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS 4
- **Backend**: Rust + Tauri 2 + SQLite (rusqlite with WAL mode)
- **Agent**: pi CLI (`pi --mode json -p …`) spawned as a subprocess
- **State**: Zustand with Immer middleware
- **UI**: Radix UI primitives + Tabler Icons + Sonner toasts

### Directory Structure

```
src/                          # React frontend
├── pages/                    # Page components
├── components/
│   ├── ui/                   # Radix-wrapped primitives
│   ├── leads/, people/       # Feature-specific components
│   └── stream-panel/         # Real-time job output display
└── lib/
    ├── store/                # Zustand stores
    ├── tauri/                # Backend integration
    ├── stream/               # pi JSONL stream parsing
    └── hooks/                # Data fetching hooks

src-tauri/src/               # Rust backend
├── commands/                # Tauri command handlers
├── db/                      # SQLite schema and queries
├── jobs/                    # Async job queue (spawns pi)
└── events.rs                # Event emission to frontend
```

### Data Flow

1. **Frontend → Backend**: Tauri `invoke()` calls in `src/lib/tauri/commands.ts`
2. **Backend → Frontend**:
   - Streaming: `Channel<StreamEvent>` for real-time job output
   - Reactive updates: Tauri events handled by `event-bridge.ts`
3. **Agent jobs**: `jobs/queue.rs` spawns `pi --mode json -p --no-session --model <id> --tools … "<prompt>"`
4. **Stream parsing**: frontend `stream-parser.ts` maps pi `AgentSessionEvent`s into `LogEntry`s

### Job System

Research/scoring jobs spawn pi subprocesses:

- Max 5 concurrent jobs (semaphore-based)
- 10-minute timeout per job
- Output streams to frontend via Tauri channels
- Results parsed and stored in SQLite on completion
- Override binary with `PI_PATH` / `PI_BIN`

### Important Files

| Purpose | Path |
| --- | --- |
| Job runner (pi spawn) | `src-tauri/src/jobs/queue.rs` |
| Stream type classification | `src-tauri/src/jobs/stream_processor.rs` |
| Frontend stream parser | `src/lib/stream/stream-parser.ts` |
| Model list | `src/config/agent-models.json` |
| Settings store | `src/lib/store/settings-store.ts` |

## Database

Location: `~/.local/share/qual/data.db`

Tables: `leads`, `people`, `prompts`, `scoring_config`, `lead_scores`, `jobs`, `job_logs`, `settings`

Note: `jobs.claude_session_id` / `jobs.claude_model` column names are retained for DB compatibility; they store pi session/model metadata.
