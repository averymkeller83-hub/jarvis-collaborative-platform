---
type: analysis
title: OpenClaw & Telegram Integration Audit
created: 2026-03-24
tags:
  - openclaw
  - telegram
  - identity
  - jarvis
related:
  - '[[jarvis-control-center]]'
  - '[[openclaw]]'
---

# OpenClaw & Telegram Integration Audit

## 1. Architecture Overview

The JARVIS Control Center has **two separate Telegram integration paths** and an OpenClaw gateway connection. They serve different purposes but overlap in scope:

| Path | Purpose | Status |
|------|---------|--------|
| **GramJS (frontend)** | Full Telegram client in the browser — dialogs, messaging, real-time updates | **Working** |
| **OpenClaw Gateway** | Bot-based Telegram channel via OpenClaw sandbox | **Partially wired, not connected to Claude pipeline** |
| **Worker Telegram routes** | Previously handled bot polling | **Stubbed out (410 Gone)** |

## 2. OpenClaw Gateway (`gateway.json`)

**Location:** `~/Documents/openclaw-sandbox/config/gateway.json`

- **WebSocket endpoint:** `ws://127.0.0.1:18789`
- **Auth:** Token-based — `97db64cc...` (SHA-256 hex)
- **Telegram bot:** Enabled, token `8718834636:AAF...`, allowlist policy (user `7902061632` only)
- **Exec approvals:** `deny` (no exec capabilities)
- **Skills/marketplace:** Disabled

**Key finding:** The gateway is configured for a Telegram bot that receives DMs from a single user (Avery). It handles Telegram→OpenClaw message routing, but there is **no bridge-side code** connecting to this gateway. The bridge (`server.ts`) has zero references to OpenClaw or `ws://127.0.0.1:18789`.

## 3. OpenClaw Identity Files

### IDENTITY.md
- **Status:** Empty template — no fields filled in
- Contains placeholder fields: Name, Creature, Vibe, Emoji, Avatar
- Not customized for JARVIS identity

### SOUL.md
- **Status:** Default OpenClaw template — generic behavioral rules
- Good principles (be helpful not performative, have opinions, be resourceful) but not JARVIS-specific
- No MCU-inspired personality, no dry British humor, no user-specific context
- The continuity model relies on file-based memory per session

## 4. Frontend OpenClaw Hook (`use-openclaw.ts`)

**What it does:**
- Connects to OpenClaw gateway at `ws://127.0.0.1:18789` via browser WebSocket
- Implements the OpenClaw protocol v3 handshake (challenge → connect → auth)
- Sends `chat.send` requests and receives streaming `chat` events
- Uses a different auth token (`7ce1ac95...`) than what's in `gateway.json` (`97db64cc...`)

**Where it's used:**
- `TelegramChatView.tsx` — provides "Ask OpenClaw" functionality for Telegram messages
- `OpenClawAssist.tsx` — dedicated component for OpenClaw-assisted replies

**Key finding:** The frontend hook talks to OpenClaw **directly from the browser**, bypassing the bridge entirely. This means:
- No conversation memory is saved for OpenClaw interactions
- No JARVIS system prompt is injected
- Auth token mismatch between frontend constant and gateway config — **connection will fail**

## 5. Frontend Telegram Hook (`use-telegram.ts`)

**What it does:**
- Full GramJS Telegram client running in the browser
- Handles auth flow (phone → code → password → done)
- Fetches dialogs, messages, sends messages, real-time updates
- Complete messenger UI with optimistic updates, message caching, pagination

**Status:** **Working** — this is the primary Telegram integration. It connects as a user client (not a bot), so it has access to all dialogs, not just bot DMs.

**Key finding:** This is entirely separate from OpenClaw. It doesn't go through any AI pipeline — it's a raw Telegram messenger embedded in the dashboard.

## 6. Chat Page (`chat.tsx`)

**Two view modes:**
1. **Telegram mode** — uses `useTelegram()` hook, shows full messenger (dialog list + chat view)
2. **Conversations mode** — uses `useClaudeBridge()` hook, sends messages through bridge → Claude CLI

**System prompt handling:**
- System prompts come from agent configuration (`activeAgent.system_prompt`)
- Passed to bridge via WebSocket `chat.send` message
- Bridge stores them per-conversation in `systemPromptMap`
- No centralized JARVIS identity — each agent has its own prompt or none

**OpenClaw in chat:** The `TelegramChatView` component imports `useOpenClaw` for an "assist" feature, but this is a secondary feature, not the primary message flow.

## 7. Worker Telegram Routes (`telegram.ts`)

**Status:** Fully stubbed out — all routes return `410 Gone` with message "Telegram bot polling moved to OpenClaw gateway."

This confirms the architectural intent: Telegram bot interactions should flow through OpenClaw, not the worker. However, the bridge-side connection to OpenClaw was never implemented.

## 8. Bridge Server (`server.ts`)

**Current system prompt flow:**
1. Frontend sends `chat.send` with optional `systemPrompt` and `agentId`
2. Bridge stores prompt in `systemPromptMap` per conversation
3. On each message, bridge fetches agent memories + Obsidian vault knowledge
4. Combines: `baseSystemPrompt + memoryBlock + vaultKnowledge + MEMORY_EXTRACTION_INSTRUCTION`
5. Passes as `--system-prompt` to `claude -p` CLI process

**What's missing for JARVIS identity:**
- No centralized JARVIS persona/prompt — it's whatever the agent's `system_prompt` field contains
- No OpenClaw gateway connection
- No Telegram message ingestion from OpenClaw
- No channel-awareness in conversation memory (no `channel` field)
- No cross-channel context injection

## 9. Conversation Memory (`conversation-memory.ts`)

- Saves exchanges to `~/Documents/Obsidian Vault/Jarvis/Conversations/` as markdown
- Extracts `<memory>` tags to `Knowledge/` directory
- Auto-generates tags and wiki-link references
- **No `channel` field** — all conversations look the same regardless of source (voice, chat, telegram)

## 10. Message Flow Maps

### Current: Dashboard Chat → Claude
```
Browser → useClaudeBridge() → ws://127.0.0.1:18790 (bridge)
  → bridge spawns `claude -p` with --system-prompt
  → streams response back via WebSocket
  → saves to Obsidian + persists to Worker API
```

### Current: Telegram (GramJS) — Direct Messenger
```
Browser → useTelegram() → GramJS → Telegram API
  (no AI pipeline, just raw messaging)
```

### Current: OpenClaw — Broken/Incomplete
```
Browser → useOpenClaw() → ws://127.0.0.1:18789 (gateway)
  ❌ Auth token mismatch
  ❌ No bridge connection
  ❌ No JARVIS prompt injection
  ❌ No memory saving
```

### Intended: Telegram Bot → JARVIS (Not Yet Built)
```
Telegram user DM → OpenClaw Gateway (bot polling)
  → Bridge connects to gateway ws://127.0.0.1:18789
  → Injects JARVIS system prompt + memories
  → Sends to Claude CLI
  → Response back through OpenClaw → Telegram
  → Saves exchange with channel: "telegram"
```

## 11. Summary of Issues

| Issue | Severity | Details |
|-------|----------|---------|
| No JARVIS identity module | High | System prompts are ad-hoc per agent, no unified persona |
| Bridge has no OpenClaw connection | High | The intended Telegram→JARVIS pipeline doesn't exist |
| Auth token mismatch | Medium | Frontend uses `7ce1ac95...`, gateway expects `97db64cc...` |
| No channel field in memory | Medium | Can't distinguish voice/chat/telegram conversations |
| IDENTITY.md not configured | Low | OpenClaw's identity template is empty |
| SOUL.md is generic | Low | Not customized for JARVIS personality |

## 12. Recommendations for Phase 05

1. **Create `bridge/jarvis-identity.ts`** — single source of truth for JARVIS persona, exported as `getJarvisSystemPrompt(context)` with personality constants
2. **Wire into `server.ts`** — replace ad-hoc system prompts with JARVIS identity, inject channel-specific context
3. **Add OpenClaw gateway client to bridge** — WebSocket connection with auth, message forwarding, reconnection logic
4. **Add `channel` field to conversation-memory.ts** — tag all exchanges with their source channel
5. **Fix auth token** — sync frontend constant with gateway.json, or better yet, move OpenClaw connection to bridge only
6. **Cross-channel memory retrieval** — memory-retrieval.ts should search across all channels and surface cross-channel context naturally
