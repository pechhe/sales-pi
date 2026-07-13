import { describe, expect, test } from "bun:test";

import { parseStreamJsonEvent } from "./stream-parser";

function parse(event: Record<string, unknown>) {
  return parseStreamJsonEvent(JSON.stringify(event));
}

describe("pi stream parsing", () => {
  test("parses session init", () => {
    const [entry] = parse({
      type: "session",
      version: 3,
      id: "abc-123",
      cwd: "/tmp/research",
    });

    expect(entry).toMatchObject({
      type: "system",
      content: "Initialized pi session abc-123 in /tmp/research",
    });
  });

  test("parses tool execution start/end", () => {
    const [start] = parse({
      type: "tool_execution_start",
      toolCallId: "tool-1",
      toolName: "bash",
      args: { command: "ls /tmp" },
    });

    expect(start).toMatchObject({
      type: "tool_use",
      toolName: "Bash",
      content: "ls /tmp",
      toolInput: { command: "ls /tmp" },
    });

    const [end] = parse({
      type: "tool_execution_end",
      toolCallId: "tool-1",
      toolName: "bash",
      result: { content: [{ type: "text", text: "file.txt\n" }] },
      isError: false,
    });

    expect(end).toMatchObject({
      type: "tool_result",
      toolName: "Bash",
      content: "file.txt\n",
    });
  });

  test("emits completed assistant text from text_end, not deltas", () => {
    expect(
      parse({
        type: "message_update",
        assistantMessageEvent: { type: "text_delta", delta: "Hel" },
      })
    ).toEqual([]);

    const [entry] = parse({
      type: "message_update",
      assistantMessageEvent: {
        type: "text_end",
        content: "Hello from pi",
      },
    });

    expect(entry).toMatchObject({
      type: "assistant",
      content: "Hello from pi",
    });
  });

  test("parses toolcall_end from assistant message updates", () => {
    const [entry] = parse({
      type: "message_update",
      assistantMessageEvent: {
        type: "toolcall_end",
        toolCall: {
          type: "toolCall",
          id: "t1",
          name: "read",
          arguments: { path: "/tmp/profile.md" },
        },
      },
    });

    expect(entry).toMatchObject({
      type: "tool_use",
      toolName: "Read",
      content: "/tmp/profile.md",
    });
  });

  test("marks browser tools specially", () => {
    const [entry] = parse({
      type: "tool_execution_start",
      toolName: "browser_tabs",
      args: {},
    });

    expect(entry?.type).toBe("browser");
  });

  test("still parses legacy Claude MCP tool commands", () => {
    const [entry] = parse({
      type: "assistant",
      message: {
        content: [
          {
            type: "tool_use",
            id: "tool-1",
            name: "mcp__claude-in-chrome__get_page_text",
            input: { tabId: 42 },
          },
        ],
      },
    });

    expect(entry).toMatchObject({
      type: "tool_use",
      toolName: "Chrome: Get Page Text",
      content: "tab 42",
      toolInput: { tabId: 42 },
    });
  });

  test("still parses legacy Claude task lifecycle", () => {
    expect(
      parse({
        type: "system",
        subtype: "task_started",
        task_id: "task-1",
        description: "Research account",
        subagent_type: "researcher",
      })[0]
    ).toMatchObject({
      type: "progress",
      content: "Started task: Research account",
      toolName: "researcher",
    });
  });

  test("still reports Claude execution errors as errors", () => {
    const entries = parse({
      type: "result",
      subtype: "error_during_execution",
      is_error: true,
      duration_ms: 1250,
      num_turns: 2,
      errors: ["Process exited unexpectedly"],
      permission_denials: [
        { tool_name: "Bash", tool_use_id: "tool-2", tool_input: { command: "false" } },
      ],
    });

    expect(entries[0]).toMatchObject({
      type: "error",
      content: "Failed after 1.3s: Process exited unexpectedly",
    });
    expect(entries[1]).toMatchObject({ type: "error", content: "Permission denied: Bash" });
  });
});
