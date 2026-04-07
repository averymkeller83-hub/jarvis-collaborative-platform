---
type: analysis
title: Deploy Pipeline Audit — Research to Agent Team Flow
created: 2026-03-24
tags:
  - deploy
  - pipeline
  - research
  - kimi
related:
  - '[[JARVIS-04-Deploy-Pipeline]]'
---

# Deploy Pipeline Audit

## Executive Summary

The JARVIS Control Center has a well-architected three-tier deploy system (Bridge <-> Worker <-> Frontend) with automatic RuFlow swarm spawning on deploy completion. However, there are **critical missing pieces and broken integration points** in the research -> deploy -> auto-spawn flow.

---

## 1. Research Session CRUD (`worker/src/routes/research.ts`)

### Purpose
Manages research sessions created by Kimi bot or manually. Full CRUD with webhook ingestion.

### Key Routes
| Route | Method | Purpose |
|-------|--------|---------|
| `/api/research` | GET | List sessions (filter by status/search, paginated) |
| `/api/research/:id` | GET | Fetch single session |
| `/api/research` | POST | Create session (manual or via webhook) |
| `/api/research/:id` | PATCH | Update (status, deployed_project_id, tags, etc.) |
| `/api/research/webhook` | POST | Kimi bot webhook (Bearer token auth) |
| `/api/research/:id` | DELETE | Remove session |

### Status Flow
`new` -> `reviewed` -> `deployed` -> `archived`

### What Works
- Webhook receives research from Kimi with deduplication (`kimi_message_id`)
- Creates notifications on new research
- Stores full research context (title, summary, content, tags)
- Tracks deployment: `deployed_project_id` field
- Status transitions

### Issues
- No automatic "reviewed" status transition — research stays in "new" forever unless manually updated
- No audit trail of who deployed what research when

---

## 2. Research Page UI (`frontend/src/pages/research/index.tsx`)

### Key Components
| Component | Purpose |
|-----------|---------|
| `ResearchFeedPanel` | Main feed with filters, sorting |
| `DeployModal` | Configure project + agents for deployment |
| `ResearchCard` | Individual session card with actions |
| `NewResearchModal` | Manual research entry form |
| `ViewModal` | Full research details + export |

### Deploy Modal Flow
1. User clicks "Deploy" on a research session
2. Modal opens with project name (pre-filled), agent count (default 1), skill selector
3. User clicks "Deploy" -> Creates project, spawns agents, updates research status

### What Works
- 15-second refresh cycle
- Filters by status
- Multiple agents per deployment
- Injects research context into agent system prompts
- Export to Markdown & PDF

### Issues
- **No validation of spawn success** — assumes all agents spawned without checking API responses
- **Modal doesn't show deploy results** — silently closes on success without confirmation
- **No error handling for agent spawn failures** — research status updated to "deployed" even if agents fail
- **No retry mechanism** for failed spawns
- **Orphaned research** if project creation succeeds but agent spawn fails

---

## 3. Projects (`worker/src/routes/projects.ts`, `frontend/src/pages/projects/`)

### Endpoints
| Endpoint | Purpose |
|----------|---------|
| `POST /api/projects` | Create (name, path, description, teams_enabled) |
| `GET /api/projects` | List all |
| `GET /api/projects/:id` | Single project details |
| `PATCH /api/projects/:id` | Update metadata |
| `DELETE /api/projects/:id` | Delete project |

### What Works
- Projects persist in D1 database
- Teams flag, agent spawning via modal, activity feeds
- "Launch All Swarms" button

### Issues
- No automatic swarm initialization when project created from research
- No connection to RuFlow swarm session
- No cleanup of stale agents when project archived
- "Launch All Swarms" hardcodes topology/maxAgents

---

## 4. Bridge Server (`bridge/server.ts`, ~1480 lines)

### Architecture
```
Frontend (WebSocket) <-> Bridge (Bun) <-> Worker API (Cloudflare)
                              |
                         RuFlow CLI (ruflo)
                         Claude CLI
```

### handleDeploy() Flow (lines 851-966)
1. Run DB migration (`npm run db:migrate:remote`)
2. Deploy worker (`npm run deploy`)
3. Build frontend (`npm run build`)
4. Deploy frontend (`npx wrangler pages deploy`)
5. **[AUTO-SPAWN]** Fetch latest "new" research session
6. Create swarm session (`POST /api/swarm/sessions`)
7. Spawn RuFlow: `ruflo swarm init --topology star --max-agents 5`
8. Stream RuFlow output to frontend (`deploy.output` events)
9. Send `deploy.done` event

### What Works
- Sequential deployment steps with error handling
- Clean environment for subprocesses
- Streaming output to frontend
- Logs deployment activity to Worker DB

### Issues
- Auto-spawn hardcodes topology & agent count
- **RuFlow agents don't receive research content** — only a brief summary in the task
- **No validation that RuFlow swarm actually started** (no exit code check)
- **Global `activeSwarmSessionId`** — only tracks ONE swarm at a time
- Swarm output goes to `deploy.output` events, not `swarm_output` events

---

## 5. Swarm Sessions (`worker/src/routes/swarm.ts`)

### Endpoints
| Route | Method | Purpose |
|-------|--------|---------|
| `/api/swarm/sessions` | GET | List recent sessions (last 20) |
| `/api/swarm/sessions` | POST | Create session |
| `/api/swarm/sessions/:id` | PATCH | Update session status |

### Issues
- No `swarm_agents` table — no per-agent records linked to sessions
- No `project_id` or `research_id` in swarm sessions
- No webhook for agent updates — frontend must poll
- No automatic cleanup when agents finish

---

## 6. Agent Spawning (`worker/src/routes/agents.ts`)

### Key Routes
| Route | Purpose |
|-------|---------|
| `POST /api/agents` | Create agent (project_id, name, task, system_prompt, skills) |
| `POST /api/agents/:id/heartbeat` | Status update (working/idle/blocked/terminated) |
| `POST /api/agents/:id/signal` | Send signal (pause/resume/stop) |

### Issues
- No deployment context — agents don't know they came from research
- Heartbeat timeout: if agent stops heartbeating, status stays "working" forever
- No research ID linkage for traceability

---

## Intended Flow & Broken Points

```
Kimi -> POST /api/research/webhook -> research session (status="new")
           |
User sees research in feed (15s refresh)
           |
User clicks Deploy -> DeployModal opens
           |
Frontend: POST /api/projects -> creates project
          POST /api/agents (per agent) -> spawns agents
          PATCH /api/research/:id -> status="deployed"
           |
   [BROKEN] No automatic swarm launch happens here!
           |
Bridge handleDeploy() (separate manual trigger):
   -> Deploys system (migration, build, deploy)
   -> Fetches latest "new" research  <-- [BROKEN: looks for "new", not "deployed"]
   -> Spawns RuFlow swarm            <-- [BROKEN: no project/research linkage]
   -> Streams output                 <-- [BROKEN: wrong event type for swarm UI]
```

---

## Critical Issues Summary

| # | Issue | Impact | Priority |
|---|-------|--------|----------|
| 1 | **Auto-spawn targets "new" research, not "deployed"** | Auto-spawn may never fire after user deploys | Critical |
| 2 | **No research context passed to RuFlow agents** | Agents don't know what to work on | Critical |
| 3 | **No link between project and swarm session** | Can't trace project -> research -> agents | High |
| 4 | **RuFlow output uses wrong event type** | Blank swarm UI after deploy | High |
| 5 | **No RuFlow swarm init validation** | Silent failures | High |
| 6 | **Global activeSwarmSessionId** | Breaks multi-swarm scenarios | Medium |
| 7 | **No real-time agent status push** | 10s polling lag in UI | Medium |
| 8 | **No cleanup of stale agents/projects** | Orphaned resources | Medium |
| 9 | **No error recovery in deploy modal** | User can't retry failed deploys | Medium |
| 10 | **Projects table missing research_id** | No traceability | Medium |

---

## Recommended Fix Sequence

### Phase 1: Fix Auto-Spawn Trigger (Critical)
- Change research fetch to look for recently "deployed" sessions, or add a dedicated `POST /api/research/:id/deploy-swarm` endpoint called by frontend
- Validate RuFlow swarm init succeeded (check exit code)
- Store `swarm_session_id` in project table

### Phase 2: Improve Context Passing (Critical)
- Add `research_id`, `research_content` to swarm session creation
- Pass deployed project ID to RuFlow task description
- Pass agent configurations so agents know their roles

### Phase 3: Real-Time Monitoring (High)
- Emit `swarm_output` events from bridge post-deploy
- WebSocket push for agent status changes
- Sync swarm_agents table from RuFlow updates
- Update `project.agent_count` in real-time

### Phase 4: Traceability & Cleanup (Medium)
- Add columns: `projects.research_id`, `projects.deployed_at`, `projects.swarm_session_id`
- Auto-archive old deployed research
- Auto-terminate agents when project archived

---

## Key File Reference

| Component | Path |
|-----------|------|
| Research CRUD | `worker/src/routes/research.ts` |
| Research UI | `frontend/src/pages/research/index.tsx` |
| Projects CRUD | `worker/src/routes/projects.ts` |
| Projects UI (list) | `frontend/src/pages/projects/index.tsx` |
| Projects UI (detail) | `frontend/src/pages/projects/detail.tsx` |
| Bridge/Deploy | `bridge/server.ts` (lines 851-966) |
| Swarm Sessions | `worker/src/routes/swarm.ts` |
| Agent CRUD | `worker/src/routes/agents.ts` |
| Frontend API lib | `frontend/src/lib/api.ts` |
| WS Hook | `frontend/src/lib/use-claude-bridge.ts` |
