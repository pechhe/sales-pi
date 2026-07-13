// Log entry types shown in the stream panel
export type LogEntryType =
  | "system"
  | "assistant"
  | "thinking"
  | "tool_use"
  | "tool_result"
  | "error"
  | "info"
  | "progress"
  | "browser"
  | "redirect";

// Server-side log entry (numeric timestamp)
export interface LogEntry {
  type: LogEntryType;
  content: string;
  toolName?: string;
  timestamp: number;
  usage?: UsageStats;
  metadata?: ToolResultMetadata;
  toolInput?: Record<string, unknown>;
}

// Client-side log entry (Date object + id)
export interface ClientLogEntry extends Omit<LogEntry, "timestamp"> {
  id: string;
  timestamp: Date;
}

// Aggregated usage stats for display
interface UsageStats {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
  totalCostUsd?: number;
  webSearchRequests?: number;
}

// Metadata for tool results
interface ToolResultMetadata {
  durationMs?: number;
  durationSeconds?: number;
  numFiles?: number;
  truncated?: boolean;
  query?: string;
  urls?: string[];
  tabId?: number;
}

// ---------------------------------------------------------------------------
// Pi agent harness JSON event stream (--mode json)
// https://github.com/earendil-works/pi-mono (docs/json.md)
// ---------------------------------------------------------------------------

export interface PiSessionEvent {
  type: "session";
  version?: number;
  id?: string;
  timestamp?: string;
  cwd?: string;
}

export interface PiAgentLifecycleEvent {
  type: "agent_start" | "agent_end" | "turn_start" | "turn_end";
  messages?: unknown[];
  message?: PiMessage;
  toolResults?: unknown[];
}

export interface PiMessageContentText {
  type: "text";
  text: string;
}

export interface PiMessageContentThinking {
  type: "thinking";
  thinking: string;
}

export interface PiMessageContentToolCall {
  type: "toolCall" | "tool_use";
  id?: string;
  name: string;
  arguments?: Record<string, unknown>;
  input?: Record<string, unknown>;
}

export type PiMessageContent =
  | PiMessageContentText
  | PiMessageContentThinking
  | PiMessageContentToolCall
  | { type: string; [key: string]: unknown };

export interface PiMessage {
  role: string;
  content?: PiMessageContent[] | string;
  model?: string;
  provider?: string;
  customType?: string;
  display?: boolean;
  timestamp?: number;
}

export interface PiAssistantMessageEvent {
  type: string;
  delta?: string;
  content?: string;
  contentIndex?: number;
  toolCall?: PiMessageContentToolCall;
  partial?: PiMessage;
}

export interface PiMessageEvent {
  type: "message_start" | "message_update" | "message_end";
  message?: PiMessage;
  assistantMessageEvent?: PiAssistantMessageEvent;
}

export interface PiToolExecutionEvent {
  type: "tool_execution_start" | "tool_execution_update" | "tool_execution_end";
  toolCallId?: string;
  toolName?: string;
  args?: Record<string, unknown>;
  partialResult?: unknown;
  result?: unknown;
  isError?: boolean;
}

export interface PiCompactionEvent {
  type: "compaction_start" | "compaction_end" | "auto_retry_start" | "auto_retry_end" | "queue_update";
  [key: string]: unknown;
}

export interface PiErrorEvent {
  type: "error";
  error?: string;
  message?: string;
}

export type PiStreamEvent =
  | PiSessionEvent
  | PiAgentLifecycleEvent
  | PiMessageEvent
  | PiToolExecutionEvent
  | PiCompactionEvent
  | PiErrorEvent
  | { type: string; [key: string]: unknown };

// Back-compat alias used by older imports
export type ClaudeStreamEvent = PiStreamEvent;
export type ClaudeContentBlock = PiMessageContent;
export type ClaudeToolResultBlock = {
  type: "tool_result";
  tool_use_id: string;
  content: string | Array<{ type: string; text?: string }>;
  is_error?: boolean;
};
