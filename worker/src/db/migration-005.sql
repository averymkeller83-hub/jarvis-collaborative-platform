CREATE TABLE IF NOT EXISTS research_sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'new',
  source TEXT NOT NULL DEFAULT 'manual',
  kimi_message_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deployed_project_id TEXT,
  FOREIGN KEY (deployed_project_id) REFERENCES projects(id)
);
