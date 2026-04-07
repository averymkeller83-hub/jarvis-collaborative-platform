---
type: analysis
title: Dashboard Data Flow Audit — Agent Status & Real-Time Data
created: 2026-03-24
tags:
  - dashboard
  - agents
  - data-flow
related:
  - '[[JARVIS-02-Agent-Status-And-Dashboard]]'
---

# Dashboard Data Flow Audit

## Executive Summary

The dashboard frontend is **well-built** and correctly wired to API endpoints via React Query with auto-refresh intervals. The core issue is **not broken API calls** — rather, the data pipeline has gaps in two areas: (1) **no `GET /api/agents/summary` endpoint** exists for aggregate stat cards, and (2) the **bridge does not send periodic heartbeats** or log activities to the Worker API during agent lifecycle events. The UI itself is functional but relies on data that never gets populated.

---

## 1. API Call Status

### Working Endpoints (Worker)

| Endpoint | Status | Notes |
|----------|--------|-------|
| `GET /api/agents` | **Working** | Returns agents with heartbeat staleness check (`is_stale` computed) |
| `GET /api/agents/:id` | **Working** | Single agent lookup |
| `POST /api/agents` | **Working** | Spawn agent — inserts to D1, sets `last_heartbeat_at = now` |
| `PATCH /api/agents/:id` | **Working** | Updates status, name, task, skills, system_prompt |
| `POST /api/agents/:id/heartbeat` | **Working** | Sets `last_heartbeat_at = NOW()` |
| `POST /api/agents/:id/signal` | **Working** | Maps pause→blocked, resume→working, stop→terminated |
| `POST /api/agents/purge-stale` | **Working** | Resets stale working agents to idle |
| `GET /api/activities` | **Working** | Paginated with filters |
| `GET /api/activities/recent` | **Working** | Time-windowed (default 60 min) |

### Missing Endpoints

| Endpoint | Impact | Priority |
|----------|--------|----------|
| `GET /api/agents/summary` | Dashboard stat cards compute counts client-side instead of using an optimized server-side aggregate | **Medium** — works but inefficient |

### Observation: Dashboard Stat Cards
The dashboard currently computes `activeAgents`, `blockedAgents`, and `completedTasks` client-side from the full agents array (lines 267-269 of `dashboard/index.tsx`). This works, but a `/api/agents/summary` endpoint would be more efficient and is expected by the task spec.

---

## 2. Why Statuses Don't Update

### Root Cause: Bridge Heartbeat Gaps

The bridge (`bridge/server.ts`) sends heartbeats **only during chat interactions** — specifically:
- **Line 588**: Sends ONE heartbeat when a `chat.send`/`chat.resume` message arrives (before spawning `claude` CLI)
- **Line 789**: Sends ONE heartbeat when the Claude process completes

**What's missing:**
- **No periodic heartbeats** while a Claude process is running (should be every 60s)
- **No status update on process completion** — the bridge doesn't `PATCH /api/agents/:id` with status `complete` when a Claude process finishes
- **No status update on process error** — if the Claude CLI errors, the agent remains in whatever status it was in
- **No activity logging** — the bridge never POSTs to `/api/activities` when agents spawn, complete, error, or when swarms start/stop

### Bridge Agent Lifecycle Events Not Tracked

| Event | Currently Logged? | Should Log? |
|-------|-------------------|-------------|
| Agent chat starts | Heartbeat only | Heartbeat + activity |
| Agent chat completes | Heartbeat only | Heartbeat + status update + activity |
| Agent chat errors | Nothing | Status update to "error" + activity |
| Swarm init | Console only | Activity log |
| Swarm stop | Console only | Activity log |
| Deploy triggered | Console only | Activity log |
| Deploy completes | Console only | Activity log |
| Memory saved | Console only | (Optional) activity log |

---

## 3. Heartbeat Mechanism Analysis

### Current DB Schema
```sql
agents.last_heartbeat_at TEXT NOT NULL  -- ISO timestamp
```

### Staleness Logic (Worker `GET /api/agents`)
```ts
const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
const isStale = a.status === 'working' && (!heartbeat || heartbeat < fiveMinAgo);
```

This is **correct** — agents with status `working` and no heartbeat within 5 minutes get flagged `is_stale: true`. The **problem** is that the bridge doesn't send heartbeats periodically, so any agent in `working` status will become stale after 5 minutes even if it's actively processing.

### What the Heartbeat Mechanism Expects
1. The bridge should send `POST /api/agents/:id/heartbeat` every ~60 seconds while a Claude process is running
2. On process completion: `PATCH /api/agents/:id` with `{ status: 'complete' }`
3. On process error: `PATCH /api/agents/:id` with `{ status: 'error', current_task: '<error message>' }`

---

## 4. Dashboard Frontend Analysis

### Refresh Intervals (All Working)

| Query | Interval | Status |
|-------|----------|--------|
| Agents | 5s | **Working** |
| Activities | 10s | **Working** |
| System Status | 30s | **Working** |
| Telegram Messages | 15s | **Working** |
| Usage Totals | 30s | **Working** |
| Usage By Agent | 30s | **Working** |
| Kimi Balance | 60s | **Working** (retry: false) |

### Status Color Mapping

Dashboard uses `getStatusColor()` from `lib/utils.ts`:
- `working` → green (#30D158) ✓
- `idle` → gray (#8E8E93) ✓
- `blocked` → red (#FF453A) ✓
- `error` → red (#FF453A) ✓
- `complete` → blue (#007AFF) ✓
- No explicit "stale" color — stale is shown via `is_stale` badge on the Agents page

### Sparkline Data
Lines 272-273: **Synthetic data** — sparklines are generated from current values, not historical data. This is acceptable given there's no historical time-series data stored.

### Activity Feed
Works correctly if activities exist in the DB. Groups by time (Just Now, Last Hour, Earlier). **Problem**: No activities are being logged by the bridge, so the feed is always empty.

---

## 5. Agents Page Analysis

The Agents page (`frontend/src/pages/agents/index.tsx`) is **fully functional**:
- Lists all agents with status, last heartbeat, current task, progress
- "Spawn Agent" POSTs to `/api/agents` ✓
- Agent detail/edit via modal ✓
- Memories modal with CRUD ✓
- Signal buttons (pause/resume/stop) ✓
- Stale indicator badge ✓
- "Purge Stale" button ✓
- Status filter tabs ✓
- 5s auto-refresh via React Query ✓

---

## 6. Recommended Fixes (Priority Order)

### P0 — Bridge: Periodic Heartbeats + Status Updates
- Add 60s heartbeat interval in `handleChatMessage()` while Claude process runs
- On process completion: PATCH agent status to `complete`
- On process error: PATCH agent status to `error` with error message

### P1 — Bridge: Activity Logging
- POST to `/api/activities` on: agent spawn, agent complete, agent error, swarm init, swarm stop, deploy start/complete
- Use `[AgentStatus]` log prefix for status operations

### P2 — Worker: Add `GET /api/agents/summary` Endpoint
- Return `{ total, working, idle, stale, error }` counts
- Use SQL aggregation for efficiency

### P3 — Dashboard: Use Summary Endpoint
- Replace client-side computation with `GET /api/agents/summary`
- Show "No data yet" for sparklines when historical data is sparse (already handled by `Sparkline` component returning null for < 2 data points)

### P4 — Bridge: RuFlow Status Parsing
- When a swarm is running, periodically parse `ruflo status --format json` and update each agent's status
