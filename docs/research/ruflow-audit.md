---
type: analysis
title: RuFlow Integration Audit — JARVIS Control Center
created: 2026-03-24
tags:
  - ruflow
  - swarm
  - agents
  - orchestration
related:
  - '[[JARVIS-03-RuFlow-Agent-Spawning]]'
---

# RuFlow Integration Audit

## 1. RuFlow Binary

- **Location:** `~/.npm-global/bin/ruflo`
- **Version:** `ruflo v3.5.42`
- **Status:** Installed and accessible

## 2. MCP Configuration (`.mcp.json`)

- RuFlow MCP server configured with command `ruflo mcp start`
- Environment: `CLAUDE_FLOW_MODE=v3`, topology `hierarchical-mesh`, max agents 15, memory `hybrid`
- `autoStart: false` — must be manually started
- **Issue:** MCP server is configured but not integrated into bridge swarm lifecycle — bridge spawns `ruflo swarm init` directly via CLI, not via MCP

## 3. Agent Team & Swarm Settings (`.claude/settings.json`)

- Agent teams enabled with `teammateMode: auto`, task lists, mailboxes
- Swarm config: `hierarchical-mesh` topology, 15 max agents
- Hooks configured for pre/post task, session management, notifications
- Permissions allow `Bash(npx @claude-flow*)` and `mcp__claude-flow__:*`
- **Issue:** Settings reference `@claude-flow/cli` (npm package) in multiple places but the binary is `ruflo` — naming inconsistency could cause confusion

## 4. Swarm State (`.swarm/state.json`)

- Last initialized: `2026-03-24T18:10:51.966Z`
- Topology: `hierarchical-mesh`, max agents: 6, strategy: `development`, v3 mode: true
- Status: `ready`
- **Issue:** State file shows `ready` but no mechanism to sync this with the Worker API or dashboard. The state file is purely local.

## 5. Bridge Server — Swarm Handlers (`bridge/server.ts`)

### 5.1 `handleSwarmInit()` (line ~393)
- Spawns `ruflo swarm init --topology <t> --max-agents <n> --v3-mode`
- Creates swarm session via Worker API `POST /api/swarm/sessions`
- Streams stdout to WebSocket clients via `swarm.init.output` messages
- Starts RuFlow status polling on success
- **Issue:** Does NOT pass `CLAUDE_FLOW_MODE=v3` or `CLAUDE_FLOW_HOOKS_ENABLED=true` as environment variables to the spawned process — the `env` field is missing from `Bun.spawn()` options
- **Issue:** Does NOT pass task description to the `ruflo swarm init` command — no `--task` argument
- **Issue:** Does NOT register individual agents in Worker API via `POST /api/agents` on spawn

### 5.2 `handleSwarmStatus()` (line ~335)
- Spawns `ruflo status --format json` and parses output
- Sends result to WebSocket as `swarm.status`
- **Issue:** The `parseAndSyncRufloStatus()` helper (line ~272) tries to extract agents from `data.agents || data.swarm?.agents` but doesn't handle all possible RuFlow v3 output formats
- **Issue:** Status polling interval is not configurable, set in `startRufloPolling()`
- **Issue:** Agent status sync to Worker API (`PATCH /api/agents/:id`) does a `fetch` but error handling is minimal — failures are silently caught

### 5.3 `handleSwarmStop()` (line ~460)
- Spawns `ruflo swarm stop`
- Stops polling, updates swarm session via `PATCH /api/swarm/sessions/:id`
- Streams output to WebSocket
- **Issue:** Does NOT update individual agent statuses to "stopped" in Worker API
- **Issue:** Does NOT clean up agent records from Worker API after stop

### 5.4 `handleSwarmInitAll()` (line ~520)
- Multi-project swarm launcher — iterates projects and spawns separate swarms
- Uses `await Bun.spawn(...).exited` to wait for each — **sequential, not parallel**
- **Issue:** No error recovery — if one project fails, continues but doesn't retry

### 5.5 Log Prefixes
- Uses `[bridge]` and `[AgentStatus]` prefixes
- **Issue:** Task requires `[Swarm]` prefix — current prefixes are inconsistent

## 6. Worker API — Swarm Routes (`worker/src/routes/swarm.ts`)

- Three endpoints implemented:
  - `GET /api/swarm/sessions` — list last 20 sessions
  - `POST /api/swarm/sessions` — create session (id, topology, max_agents, agent_count)
  - `PATCH /api/swarm/sessions/:id` — update status, stopped_at, agent_count
- **Status:** Well-structured and functional. Uses Cloudflare D1 database.
- **Issue:** No `DELETE` endpoint for cleanup
- **Issue:** No validation that session ID doesn't already exist on create (could get duplicates)

## 7. Frontend Swarm Page (`frontend/src/pages/swarm/index.tsx`)

- Full-featured swarm control page with:
  - Status cards (swarm status, topology, max agents)
  - SVG topology visualization (star, mesh, hierarchical-mesh, ring/pipeline)
  - Swarm init/stop buttons with loading states
  - Agent cards with name, type, status (color-coded), current task
  - Live log viewer with auto-scroll and clear
  - Session history with duration and time-ago formatting
- Uses `useClaudeBridge()` hook for WebSocket communication
- **Issue:** No task description input field — the form only has topology and max agents
- **Issue:** Max agents clamped to 1-10 but task says 1-15
- **Issue:** No explicit handling of `swarm_status_update`, `swarm_agent_update`, or `swarm_output` message types — the bridge sends `swarm.status`, `swarm.init.output`, etc. but the new protocol types aren't implemented yet

## 8. CLAUDE.md — RuFlow V3 Rules

- Comprehensive configuration for V3 mode
- References `npx @claude-flow/cli@latest` for CLI commands
- Documents 60+ agent types, memory commands, swarm orchestration rules
- **Issue:** References `npx @claude-flow/cli@latest` but actual binary is `ruflo` at `~/.npm-global/bin/ruflo` — may cause confusion for automated tooling

## Summary of Issues

| # | Severity | Component | Issue |
|---|----------|-----------|-------|
| 1 | **High** | bridge/handleSwarmInit | Missing env vars (CLAUDE_FLOW_MODE, CLAUDE_FLOW_HOOKS_ENABLED) on Bun.spawn() |
| 2 | **High** | bridge/handleSwarmInit | No `--task` argument passed to ruflo swarm init |
| 3 | **High** | bridge/handleSwarmInit | Agents not registered in Worker API on spawn |
| 4 | **High** | bridge/handleSwarmStop | Agent statuses not updated to "stopped" in Worker API |
| 5 | **Medium** | bridge/all handlers | Inconsistent log prefixes — should use `[Swarm]` |
| 6 | **Medium** | frontend | No task description input field in swarm init form |
| 7 | **Medium** | frontend | Max agents clamped to 10, should be 15 |
| 8 | **Medium** | bridge/WebSocket | Missing new protocol message types (swarm_status_update, swarm_agent_update, etc.) |
| 9 | **Low** | bridge/parseAndSyncRufloStatus | Incomplete RuFlow v3 output format handling |
| 10 | **Low** | worker/swarm routes | No duplicate session ID check on create |
| 11 | **Low** | config | Naming inconsistency between `ruflo` binary and `@claude-flow/cli` references |
| 12 | **Low** | .swarm/state.json | Local state not synced with Worker API or dashboard |
