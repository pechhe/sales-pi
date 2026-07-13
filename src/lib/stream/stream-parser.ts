import type {
  LogEntry,
  PiStreamEvent,
  PiMessage,
  PiMessageContent,
  PiAssistantMessageEvent,
} from "@/lib/types/agent-stream";

const MAX_TOOL_RESULT_LENGTH = 500;

/**
 * Extract text content from tool result content (handles array format)
 */
function extractToolResultContent(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    const texts: string[] = [];
    for (const c of content) {
      if (typeof c === "object" && c !== null && "type" in c) {
        const block = c as { type: string; text?: string };
        if (block.type === "text" && typeof block.text === "string") {
          texts.push(block.text);
        }
      } else if (typeof c === "string") {
        texts.push(c);
      }
    }
    return texts.join("\n");
  }

  if (content && typeof content === "object" && "content" in (content as object)) {
    return extractToolResultContent((content as { content: unknown }).content);
  }

  return JSON.stringify(content);
}

/**
 * Format tool names for display (handles MCP prefixes and snake_case)
 */
function formatToolName(toolName: string): string {
  if (toolName.startsWith("mcp__")) {
    const parts = toolName.replace("mcp__", "").split("__");
    if (parts.length >= 2) {
      const serverName = parts[0]
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ")
        .replace("Claude In Chrome", "Chrome");

      const actionName = parts
        .slice(1)
        .join("_")
        .split("_")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");

      return `${serverName}: ${actionName}`;
    }
  }

  // browser_* / agent_browser style names
  if (toolName.startsWith("browser_") || toolName.startsWith("agent_browser")) {
    return toolName
      .split("_")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  }

  const spacedName = toolName.replace(/([a-z])([A-Z])/g, "$1 $2");

  return spacedName
    .split(/[_\-]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Create a human-readable summary of tool input parameters
 */
function summarizeToolInput(toolName: string, input: Record<string, unknown>): string {
  const lower = toolName.toLowerCase();

  if ((lower === "websearch" || lower.includes("search")) && input.query) {
    return `Searching: "${input.query}"`;
  }

  if ((lower === "webfetch" || lower.includes("fetch")) && input.url) {
    return `Fetching: ${input.url}`;
  }

  if ((lower === "read" || lower.endsWith(".read")) && (input.file_path || input.path)) {
    return String(input.file_path || input.path);
  }

  if (lower === "glob" && input.pattern) {
    return String(input.pattern);
  }

  if ((lower === "grep" || lower === "find") && input.pattern) {
    return `${lower}: ${input.pattern}`;
  }

  if ((lower === "bash" || lower === "shell") && input.command) {
    return truncateContent(String(input.command), 80);
  }

  if ((lower === "write" || lower === "edit") && (input.path || input.file_path)) {
    return String(input.path || input.file_path);
  }

  if (toolName.startsWith("mcp__claude-in-chrome__") || lower.includes("browser")) {
    if (input.url) return String(input.url);
    if (input.query) return String(input.query);
    if (input.tabId) return `tab ${input.tabId}`;
    if (input.selector) return String(input.selector);
    return "";
  }

  if (Array.isArray(input.args) && input.args.every((v) => typeof v === "string")) {
    return truncateContent((input.args as string[]).join(" "), 80);
  }

  const firstValue = Object.values(input).find((v) => typeof v === "string");
  return firstValue ? truncateContent(String(firstValue), 80) : "";
}

function truncateContent(content: string, maxLength: number = MAX_TOOL_RESULT_LENGTH): string {
  if (content.length <= maxLength) return content;
  return content.slice(0, maxLength) + `... [truncated ${content.length - maxLength} chars]`;
}

function toolArgs(input: Record<string, unknown> | undefined): Record<string, unknown> {
  return input ?? {};
}

function parseMessageContent(
  content: PiMessageContent[] | string | undefined,
  timestamp: number
): LogEntry[] {
  if (!content) return [];
  if (typeof content === "string") {
    return content
      ? [{ type: "assistant", content, timestamp }]
      : [];
  }

  const entries: LogEntry[] = [];
  for (const block of content) {
    if (block.type === "text" && "text" in block && typeof block.text === "string") {
      if (block.text) {
        entries.push({ type: "assistant", content: block.text, timestamp });
      }
    } else if (
      block.type === "thinking" &&
      "thinking" in block &&
      typeof block.thinking === "string"
    ) {
      if (block.thinking) {
        entries.push({ type: "thinking", content: block.thinking, timestamp });
      }
    } else if (block.type === "toolCall" || block.type === "tool_use") {
      const name = "name" in block && typeof block.name === "string" ? block.name : "tool";
      const input =
        ("arguments" in block && block.arguments && typeof block.arguments === "object"
          ? (block.arguments as Record<string, unknown>)
          : undefined) ||
        ("input" in block && block.input && typeof block.input === "object"
          ? (block.input as Record<string, unknown>)
          : {});
      entries.push({
        type: "tool_use",
        content: summarizeToolInput(name, toolArgs(input)),
        toolName: formatToolName(name),
        toolInput: input,
        timestamp,
      });
    }
  }
  return entries;
}

function parseAssistantMessageEvent(
  event: PiAssistantMessageEvent,
  timestamp: number
): LogEntry[] {
  // Prefer complete content over streaming deltas to avoid UI spam
  switch (event.type) {
    case "text_end":
      if (event.content) {
        return [{ type: "assistant", content: event.content, timestamp }];
      }
      return [];
    case "thinking_end":
      if (event.content) {
        return [{ type: "thinking", content: event.content, timestamp }];
      }
      return [];
    case "toolcall_end":
      if (event.toolCall) {
        const name = event.toolCall.name || "tool";
        const input = toolArgs(
          event.toolCall.arguments || event.toolCall.input || undefined
        );
        return [
          {
            type: "tool_use",
            content: summarizeToolInput(name, input),
            toolName: formatToolName(name),
            toolInput: input,
            timestamp,
          },
        ];
      }
      return [];
    // Ignore start/delta noise; final events carry full content
    case "text_start":
    case "text_delta":
    case "thinking_start":
    case "thinking_delta":
    case "toolcall_start":
      return [];
    default:
      return [];
  }
}

function isBrowserTool(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.includes("browser") ||
    lower.includes("chrome") ||
    lower.startsWith("mcp__claude-in-chrome")
  );
}

/**
 * Parse a single JSON line from pi's --mode json stream (or legacy Claude stream-json)
 */
export function parseStreamJsonEvent(line: string): LogEntry[] {
  const timestamp = Date.now();

  try {
    const event = JSON.parse(line) as PiStreamEvent;
    const entries: LogEntry[] = [];

    switch (event.type) {
      case "session": {
        const session = event as { id?: string; cwd?: string };
        entries.push({
          type: "system",
          content: session.id
            ? `Initialized pi session ${session.id}${session.cwd ? ` in ${session.cwd}` : ""}`
            : "Initialized pi session",
          timestamp,
        });
        break;
      }

      case "agent_start":
        entries.push({ type: "progress", content: "Agent started", timestamp });
        break;

      case "agent_end":
        entries.push({ type: "info", content: "Agent finished", timestamp });
        break;

      case "turn_start":
      case "turn_end":
      case "queue_update":
      case "compaction_start":
      case "compaction_end":
      case "auto_retry_start":
      case "auto_retry_end":
        // Lifecycle noise — skip in the activity feed
        break;

      case "message_start": {
        const message = (event as { message?: PiMessage }).message;
        if (!message) break;
        // Skip non-display custom messages (peach bridge briefs, etc.)
        if (message.role === "custom" && message.display === false) break;
        if (message.role === "user") break; // Don't echo the prompt
        break;
      }

      case "message_update": {
        const ame = (event as { assistantMessageEvent?: PiAssistantMessageEvent })
          .assistantMessageEvent;
        if (ame) {
          entries.push(...parseAssistantMessageEvent(ame, timestamp));
        }
        break;
      }

      case "message_end": {
        const message = (event as { message?: PiMessage }).message;
        if (!message) break;
        if (message.role === "custom" && message.display === false) break;
        if (message.role === "user") break;
        if (message.role === "assistant") {
          // Prefer message_update text_end; only fall back if we got a full message
          // without prior text_end. Use content blocks but skip toolCall (emitted via
          // tool_execution_start already).
          const content = message.content;
          if (Array.isArray(content)) {
            for (const block of content) {
              if (block.type === "text" && "text" in block && block.text) {
                // Skip — text_end already covers this in normal pi streams
              } else if (block.type === "thinking" && "thinking" in block && block.thinking) {
                // Skip — thinking_end covers this
              }
            }
          }
        }
        break;
      }

      case "tool_execution_start": {
        const te = event as {
          toolName?: string;
          args?: Record<string, unknown>;
        };
        const name = te.toolName || "tool";
        const input = toolArgs(te.args);
        entries.push({
          type: isBrowserTool(name) ? "browser" : "tool_use",
          content: summarizeToolInput(name, input),
          toolName: formatToolName(name),
          toolInput: input,
          timestamp,
        });
        break;
      }

      case "tool_execution_update":
        // Partial streaming results — skip
        break;

      case "tool_execution_end": {
        const te = event as {
          toolName?: string;
          result?: unknown;
          isError?: boolean;
        };
        const content = truncateContent(extractToolResultContent(te.result) || "Tool completed");
        entries.push({
          type: te.isError ? "error" : "tool_result",
          content,
          toolName: te.toolName ? formatToolName(te.toolName) : undefined,
          timestamp,
        });
        break;
      }

      // ------------------------------------------------------------------
      // Legacy Claude Code stream-json (kept so old job logs still render)
      // ------------------------------------------------------------------
      case "system": {
        const sys = event as Record<string, unknown>;
        if (sys.skip_transcript === true) break;
        if (sys.subtype === "init") {
          entries.push({
            type: "system",
            content: `Initialized session with model: ${sys.model || "unknown"}`,
            timestamp,
          });
        } else if (sys.subtype === "task_started") {
          entries.push({
            type: "progress",
            content: `Started task: ${String(sys.description || sys.task_id || "unknown")}`,
            toolName: sys.subagent_type ? String(sys.subagent_type) : undefined,
            timestamp,
          });
        } else if (sys.subtype === "task_progress") {
          entries.push({
            type: "progress",
            content: String(sys.summary || sys.description || ""),
            toolName: sys.last_tool_name
              ? formatToolName(String(sys.last_tool_name))
              : undefined,
            timestamp,
          });
        } else if (sys.subtype === "task_updated") {
          const patch =
            typeof sys.patch === "object" && sys.patch !== null
              ? (sys.patch as Record<string, unknown>)
              : {};
          const status = String(patch.status || "updated");
          const detail = patch.error || patch.description || sys.task_id || "unknown";
          entries.push({
            type: status === "failed" || patch.error ? "error" : "progress",
            content: `Task ${status}: ${String(detail)}`,
            timestamp,
          });
        } else if (sys.subtype === "task_notification") {
          const status = String(sys.status || "completed");
          entries.push({
            type: status === "failed" ? "error" : "info",
            content: `Task ${status}: ${String(sys.summary || sys.task_id || "unknown")}`,
            timestamp,
          });
        }
        break;
      }

      case "assistant": {
        const message = (event as { message?: PiMessage }).message;
        entries.push(...parseMessageContent(message?.content, timestamp));
        break;
      }

      case "user": {
        const message = (event as { message?: { content?: unknown } }).message;
        const content = message?.content;
        if (Array.isArray(content)) {
          for (const block of content) {
            if (
              block &&
              typeof block === "object" &&
              (block as { type?: string }).type === "tool_result"
            ) {
              const tr = block as {
                content?: unknown;
                is_error?: boolean;
              };
              const contentStr = extractToolResultContent(tr.content);
              if (contentStr.startsWith("REDIRECT DETECTED:")) {
                const urlMatch = contentStr.match(/Redirect URL: (https?:\/\/[^\s]+)/);
                entries.push({
                  type: "redirect",
                  content: urlMatch
                    ? `Redirecting to ${urlMatch[1]}`
                    : "Redirect detected - follow-up fetch needed",
                  timestamp,
                });
              } else {
                entries.push({
                  type: tr.is_error ? "error" : "tool_result",
                  content: truncateContent(contentStr),
                  timestamp,
                });
              }
            }
          }
        }
        break;
      }

      case "result": {
        const resultEvent = event as {
          subtype?: string;
          is_error?: boolean;
          duration_ms?: number;
          num_turns?: number;
          errors?: string[];
          permission_denials?: Array<string | { tool_name?: string }>;
        };
        const durationSec = resultEvent.duration_ms
          ? (resultEvent.duration_ms / 1000).toFixed(1)
          : "?";

        if (resultEvent.subtype === "success") {
          entries.push({
            type: "info",
            content: `Completed in ${durationSec}s (${resultEvent.num_turns || "?"} turns)`,
            timestamp,
          });
        } else if (resultEvent.is_error || resultEvent.subtype?.startsWith("error")) {
          entries.push({
            type: "error",
            content: resultEvent.errors?.length
              ? `Failed after ${durationSec}s: ${resultEvent.errors.join("; ")}`
              : `Failed after ${durationSec}s (${resultEvent.subtype || "unknown error"})`,
            timestamp,
          });
        } else {
          entries.push({
            type: "info",
            content: `Task finished (${durationSec}s)`,
            timestamp,
          });
        }

        if (resultEvent.permission_denials?.length) {
          const deniedTools = resultEvent.permission_denials.map((denial) =>
            typeof denial === "string" ? denial : denial.tool_name || "unknown tool"
          );
          entries.push({
            type: "error",
            content: `Permission denied: ${deniedTools.join(", ")}`,
            timestamp,
          });
        }
        break;
      }

      case "content_block_start": {
        const block = (event as { content_block?: PiMessageContent }).content_block;
        if (block) entries.push(...parseMessageContent([block], timestamp));
        break;
      }

      case "content_block_delta": {
        const delta = (event as { delta?: { text?: string; thinking?: string } }).delta;
        if (delta?.text) {
          entries.push({ type: "assistant", content: delta.text, timestamp });
        } else if (delta?.thinking) {
          entries.push({ type: "thinking", content: delta.thinking, timestamp });
        }
        break;
      }

      case "tool_result": {
        const toolResultEvent = event as { is_error?: boolean; output?: string };
        entries.push({
          type: toolResultEvent.is_error ? "error" : "tool_result",
          content: truncateContent(toolResultEvent.output || "Tool completed"),
          timestamp,
        });
        break;
      }

      case "mcp":
      case "browser":
        entries.push({
          type: "browser",
          content:
            "message" in event && event.message ? String(event.message) : JSON.stringify(event),
          timestamp,
        });
        break;

      case "error":
        entries.push({
          type: "error",
          content:
            "error" in event && event.error
              ? String(event.error)
              : "message" in event && event.message
                ? String(event.message)
                : "Unknown error",
          timestamp,
        });
        break;

      default:
        // Unknown event types are ignored to keep the feed clean
        break;
    }

    return entries;
  } catch {
    // Return empty rather than error entry to avoid noise from partial chunks
    return [];
  }
}

/**
 * Categorize non-JSON raw output from the agent process
 */
export function parseRawOutput(text: string): LogEntry | null {
  const timestamp = Date.now();
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (/^error:/i.test(trimmed) || /exception|traceback/i.test(trimmed)) {
    return { type: "error", content: trimmed, timestamp };
  }

  if (/^warn(ing)?:/i.test(trimmed)) {
    return { type: "info", content: trimmed, timestamp };
  }

  if (/^(processing|loading|fetching|searching|reading|writing)/i.test(trimmed)) {
    return { type: "progress", content: trimmed, timestamp };
  }

  if (/^(navigat|click|scroll|screenshot|browser)/i.test(trimmed)) {
    return { type: "browser", content: trimmed, timestamp };
  }

  return { type: "info", content: trimmed, timestamp };
}
