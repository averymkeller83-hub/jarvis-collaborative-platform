-- Migration 007: Agent execution traces
-- Adapted from OpenJarvis TraceStore — records every agent interaction for learning

CREATE TABLE IF NOT EXISTS traces (
  id TEXT PRIMARY KEY,
  agent_id TEXT,
  conversation_id TEXT NOT NULL,
  query TEXT NOT NULL,
  steps TEXT NOT NULL DEFAULT '[]',
  total_turns INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  tool_calls_count INTEGER NOT NULL DEFAULT 0,
  memories_extracted INTEGER NOT NULL DEFAULT 0,
  success INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  feedback_score REAL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  duration_ms INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_traces_agent_id ON traces(agent_id);
CREATE INDEX IF NOT EXISTS idx_traces_conversation_id ON traces(conversation_id);
CREATE INDEX IF NOT EXISTS idx_traces_started_at ON traces(started_at);
CREATE INDEX IF NOT EXISTS idx_traces_success ON traces(success);
