---
type: analysis
title: Memory System & Obsidian Sync Audit
created: 2026-03-24
tags:
  - memory
  - obsidian
  - audit
related:
  - '[[bridge/obsidian-sync]]'
  - '[[bridge/server]]'
  - '[[worker/src/routes/agents]]'
  - '[[worker/src/routes/memories]]'
---

# Memory System & Obsidian Sync Audit

## Overview

Audited the Obsidian sync module (`bridge/obsidian-sync.ts`), the bridge server (`bridge/server.ts`), the worker agent/memory API endpoints (`worker/src/routes/agents.ts`, `worker/src/routes/memories.ts`), and the local Obsidian vault at `~/Documents/Obsidian Vault/`.

## Current State

### Obsidian Vault (`~/Documents/Obsidian Vault/Jarvis/`)
- **Exists**: Yes — directories created: `Activity/`, `Agents/`, `Conversations/`, `Knowledge/`, `Research/`
- **Content**: Almost empty. Only `Knowledge/github-profile.md` has content. All other directories are empty.
- **Sync state**: `.sync-state.json` is `{}` — indicates sync has run but found no data from the API, or API calls are failing silently.
- **`_Index.md`**: Generated correctly, only references the one Knowledge file.
- **Missing directories per task spec**: `Decisions/` and `Daily/` do not exist — the sync module's `DIRS` constant only defines `Research`, `Agents`, `Activity`, `Conversations`, `Knowledge`.

### ObsidianSync Class (`bridge/obsidian-sync.ts`)

#### What Works
- **Directory creation**: `ensureDirs()` uses `mkdirSync({recursive: true})` — reliable.
- **Knowledge cache**: Reads `.md` files from `Knowledge/`, strips YAML front matter, builds a `<vault_knowledge>` context block. This works.
- **Knowledge watcher**: Uses `fs.watch()` with 500ms debounce. Functional but only starts if `Knowledge/` exists at boot time.
- **Sync loop**: `setInterval` at 5-minute intervals starts correctly.
- **Index generation**: Produces a valid `_Index.md` with wiki-links.

#### Issues Found

1. **Authentication model is fragile**: Constructor takes a raw `token` string. The bridge's `initObsidianSync()` tries `JARVIS_AUTH_TOKEN` first, then falls back to `JARVIS_PASSPHRASE` auto-login. The token is obtained once at startup and never refreshed. If the token expires (JWTs typically do), all API calls will silently return 401 errors which get caught as "sync errors" with no specific auth-failure logging.

2. **No auth-specific error handling**: The `get()` helper throws on non-200 status but doesn't distinguish 401/403 (auth expired) from 404/500 (data issues). All errors are caught generically in `sync()` as "Sync error" with no recovery path.

3. **Sync state always `{}`**: The `.sync-state.json` is empty despite sync having run. This means either:
   - API endpoints return empty arrays (most likely — no data in D1 yet)
   - API calls are failing and errors are swallowed by `Promise.allSettled`
   The error logging in `sync()` only logs rejected promises, but `get()` returning empty arrays is a "success" that writes no files.

4. **No completion confirmation log**: The task spec requires `[ObsidianSync] Sync completed successfully` but current code logs `[obsidian-sync] Sync complete in Xs` — different prefix format and wording.

5. **Silent error swallowing**: Multiple `catch {}` blocks with no logging:
   - `refreshKnowledgeCache()` outer catch (line 121)
   - `loadState()` catch (line 405)
   - `listDir()` catch (line 434)
   - Agent memory fetch catch (line 231)

6. **Missing directories**: `DIRS` constant doesn't include `Decisions` or `Daily` as required by the vault schema task.

7. **No `<memory>` tag extraction in sync**: The sync module pulls conversations from the API but doesn't extract `<memory>` tags from conversation content to populate `Knowledge/`.

8. **File watcher race condition**: `watchKnowledge()` checks `existsSync(KNOWLEDGE_DIR)` but `ensureDirs()` is called before `watchKnowledge()` in `start()` — so this should always exist. However, if `ensureDirs()` fails (disk permission issue), the watcher silently skips without error.

### Bridge Server (`bridge/server.ts`)

#### What Works
- **Memory injection into prompts**: The `handleChatMessage()` function injects vault knowledge via `obsidianSync?.getCachedKnowledge()` into the system prompt as `<vault_knowledge>`.
- **Memory extraction from responses**: `extractMemoryTags()` parses `<memory key="...">` tags from Claude responses and saves them via the Worker API (`saveAgentMemory()`).
- **Agent memory fetch**: Fetches agent memories from Worker API and injects as `<agent_memories>` block.
- **Auto-login fallback**: `initObsidianSync()` handles both `JARVIS_AUTH_TOKEN` and `JARVIS_PASSPHRASE`.

#### Issues Found

1. **No Obsidian vault write for extracted memories**: When `<memory>` tags are found in responses (lines 691-703), they are saved to the Worker API only — NOT written to `Knowledge/` directory in the Obsidian vault. This means the local vault never gets new knowledge from conversations.

2. **No conversation persistence to vault**: Conversations are persisted to the Worker D1 database via `persistMessage()`, but never written as markdown files to `Conversations/` in the vault. The sync module pulls from the API, but if the API has no conversation data (or returns empty), nothing gets written locally.

3. **No dedicated conversation memory module**: The task spec calls for a `bridge/conversation-memory.ts` module — this doesn't exist yet. Conversation saving is done only via HTTP POST to the Worker API.

4. **No memory retrieval module**: The task spec calls for `bridge/memory-retrieval.ts` — this doesn't exist. Current "retrieval" is just `getCachedKnowledge()` which reads all Knowledge files, not contextual/relevant ones.

5. **Memory only works for agent conversations**: The `<memory>` extraction only runs when `agentId` is set (line 691). Non-agent conversations (e.g., direct voice/chat) don't get memory extraction.

6. **Single WebSocket client**: `activeWs` holds only the latest connected client — if two tabs connect, the first loses responses. This is by design but worth noting.

### Worker API (`worker/src/routes/agents.ts` + `memories.ts`)

#### What Works
- Full CRUD for agents with heartbeat tracking and stale detection.
- Memory CRUD (GET list, PUT upsert, DELETE) per agent via `agent_memories` table.
- Parameterized SQL queries — no injection risk.

#### Issues Found

1. **No conversation endpoints visible**: The sync module calls `/conversations` and `/conversations/:id`, but these routes aren't in `agents.ts`. They must be defined elsewhere (likely a separate `conversations.ts` route file). If these endpoints don't exist or are broken, `syncConversations()` would fail silently.

2. **Memories scoped to agents only**: The `agent_memories` table is keyed by `agent_id + key`. There's no general-purpose memory store for user preferences or cross-agent knowledge. The vault's `Knowledge/` directory serves this role locally, but there's no API equivalent.

3. **No search/query capability**: Memory retrieval is a flat list — no keyword search, no tag filtering. The memory retrieval module (task spec) would need to implement search locally against vault files.

## Summary of All Issues

| # | Component | Issue | Severity |
|---|-----------|-------|----------|
| 1 | ObsidianSync | Token never refreshed after startup | Medium |
| 2 | ObsidianSync | No auth-specific error logging (401 vs 500) | Medium |
| 3 | ObsidianSync | Silent error swallowing in multiple catch blocks | Medium |
| 4 | ObsidianSync | Log prefix `[obsidian-sync]` doesn't match spec `[ObsidianSync]` | Low |
| 5 | ObsidianSync | Missing `Decisions/` and `Daily/` directories | Medium |
| 6 | Bridge | Extracted `<memory>` tags not written to Obsidian vault | High |
| 7 | Bridge | No local conversation saving to vault markdown | High |
| 8 | Bridge | No `conversation-memory.ts` module | High |
| 9 | Bridge | No `memory-retrieval.ts` module | High |
| 10 | Bridge | Memory extraction only for agent conversations | Medium |
| 11 | Worker API | No keyword search on memories | Low |
| 12 | Vault | Almost empty — only 1 Knowledge file, no conversations/research/agents | Info |

## Recommendations

1. **Create `conversation-memory.ts`** — Save every exchange to `Conversations/` as structured markdown with YAML front matter.
2. **Create `memory-retrieval.ts`** — Keyword search across `Knowledge/` and `Conversations/` for contextual injection.
3. **Fix `<memory>` dual-write** — When tags are extracted, save to both Worker API AND `Knowledge/` vault files.
4. **Add `Decisions/` and `Daily/` directories** to the `DIRS` constant.
5. **Add `[ObsidianSync]` prefix logging** to all error paths with specific auth failure detection.
6. **Add token refresh logic** — Re-authenticate when API returns 401.
