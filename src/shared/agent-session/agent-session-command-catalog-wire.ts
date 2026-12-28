/** Provider slash menu excludes terminal-only commands; skill names came from loaded skills rather than built-ins. */
export type AgentSessionSlashCommand = {
  name: string
  kind: 'command' | 'skill'
  /** Membership is authoritative, but this provider report did not classify the name. */
  kindUnspecified?: true
  /** Provider-authored row text; absent when the report carried names only. */
  /** Provider-authored display label when it differs from the name. */
  displayName?: string
  description?: string
  /** Provider-authored argument sketch, e.g. `<issue-url>`. */
  argumentHint?: string
  /** The provider's own built-in command, not a user command or skill of the same name. */
  builtin?: true
  /** The skill file the provider selects this skill by; two skills may share a name. */
  path?: string
  /** Shown but not pickable, and why (e.g. an MCP server still connecting or needing sign-in). */
  unavailableReason?: string
  /** Served by an MCP server; offered only at the start of a prompt. */
  mcp?: true
}

/** Per-session provider commands; older hosts return method_not_found and clients retain their curated catalog. */
export type AgentSessionCommandsResult = {
  commands?: AgentSessionSlashCommand[]
  commandsPending?: boolean
}
