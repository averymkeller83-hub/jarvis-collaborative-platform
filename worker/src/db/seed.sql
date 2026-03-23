-- Demo seed data for Jarvis Control Center

-- Projects
INSERT OR IGNORE INTO projects (id, name, path, description, status, created_at, updated_at, agent_count, last_activity) VALUES
  ('proj-001', 'OpenClaw UI', '/projects/openclaw-ui', 'React-based UI for the OpenClaw legal document platform', 'active', '2026-01-15T10:00:00Z', '2026-03-15T14:30:00Z', 3, '2026-03-15T14:30:00Z'),
  ('proj-002', 'Jarvis Core', '/projects/jarvis-core', 'Core AI orchestration engine and agent runtime', 'active', '2026-02-01T08:00:00Z', '2026-03-15T16:00:00Z', 2, '2026-03-15T16:00:00Z'),
  ('proj-003', 'Sakura Radio', '/projects/sakura-radio', 'Lo-fi music streaming web app with ambient visuals', 'active', '2026-02-20T12:00:00Z', '2026-03-14T20:00:00Z', 1, '2026-03-14T20:00:00Z'),
  ('proj-004', 'Control Center', '/projects/control-center', 'This dashboard — Jarvis management interface', 'active', '2026-02-18T09:00:00Z', '2026-03-15T17:00:00Z', 1, '2026-03-15T17:00:00Z'),
  ('proj-005', 'Etsy Habit Tracker', '/projects/etsy-habit-tracker', 'Goal & habit tracker planner for Etsy shop', 'complete', '2026-03-01T10:00:00Z', '2026-03-10T18:00:00Z', 0, '2026-03-10T18:00:00Z');

-- Agents
INSERT OR IGNORE INTO agents (id, name, display_name, project_id, status, current_task, session_key, spawned_at, last_heartbeat_at, spawned_by, completed_tasks, total_tasks, avatar_seed, tags, memory_usage, cpu_usage) VALUES
  ('agent-001', 'frontend-builder', 'Frontend Builder', 'proj-001', 'working', 'Implementing new component library with glass morphism design', 'agent:main:sub:a1b2c3', '2026-03-15T12:00:00Z', '2026-03-15T17:00:00Z', 'user', 12, 15, 'seed-alpha', '["react","ui","frontend"]', 256, 45.2),
  ('agent-002', 'test-runner', 'Test Runner', 'proj-001', 'idle', NULL, 'agent:main:sub:d4e5f6', '2026-03-15T13:00:00Z', '2026-03-15T16:50:00Z', 'user', 8, 8, 'seed-beta', '["testing","ci"]', 128, 2.1),
  ('agent-003', 'api-designer', 'API Designer', 'proj-001', 'blocked', 'Waiting for approval: schema migration for v2 endpoints', 'agent:main:sub:g7h8i9', '2026-03-15T10:00:00Z', '2026-03-15T16:30:00Z', 'user', 5, 7, 'seed-gamma', '["api","backend"]', 192, 0.5),
  ('agent-004', 'orchestrator', 'Orchestrator', 'proj-002', 'working', 'Optimizing agent scheduling algorithm for parallel task execution', 'agent:main:sub:j1k2l3', '2026-03-15T08:00:00Z', '2026-03-15T17:00:00Z', 'system', 20, 25, 'seed-delta', '["core","scheduling"]', 512, 68.7),
  ('agent-005', 'memory-manager', 'Memory Manager', 'proj-002', 'working', 'Implementing vector store for long-term agent memory', 'agent:main:sub:m4n5o6', '2026-03-15T09:00:00Z', '2026-03-15T16:55:00Z', 'system', 15, 18, 'seed-epsilon', '["memory","vectordb"]', 384, 35.4),
  ('agent-006', 'music-curator', 'Music Curator', 'proj-003', 'idle', NULL, 'agent:main:sub:p7q8r9', '2026-03-14T14:00:00Z', '2026-03-14T20:00:00Z', 'user', 30, 30, 'seed-zeta', '["audio","playlist"]', 96, 1.0),
  ('agent-007', 'deploy-agent', 'Deploy Agent', 'proj-004', 'working', 'Deploying Jarvis Control Center to Cloudflare', 'agent:main:sub:s1t2u3', '2026-03-15T16:00:00Z', '2026-03-15T17:00:00Z', 'user', 2, 4, 'seed-eta', '["deploy","cloudflare"]', 148, 22.3);

-- Activities (recent)
INSERT OR IGNORE INTO activities (id, activity_type, severity, title, description, actor_type, actor_id, actor_name, project_id, agent_id, timestamp, metadata, is_read, requires_action, action_taken) VALUES
  ('act-001', 'agent-spawned', 'info', 'Deploy Agent spawned', 'New agent started for Cloudflare deployment task', 'system', NULL, 'System', 'proj-004', 'agent-007', '2026-03-15T16:00:00Z', '{}', 0, 0, 0),
  ('act-002', 'task-completed', 'success', 'Component library v2 complete', 'Frontend Builder finished the glass morphism component set', 'agent', 'agent-001', 'Frontend Builder', 'proj-001', 'agent-001', '2026-03-15T15:30:00Z', '{}', 0, 0, 0),
  ('act-003', 'agent-blocked', 'warning', 'API Designer needs approval', 'Schema migration requires manual review before proceeding', 'agent', 'agent-003', 'API Designer', 'proj-001', 'agent-003', '2026-03-15T15:00:00Z', '{}', 0, 1, 0),
  ('act-004', 'task-completed', 'success', 'Test suite green', 'All 142 tests passing after latest changes', 'agent', 'agent-002', 'Test Runner', 'proj-001', 'agent-002', '2026-03-15T14:45:00Z', '{}', 1, 0, 0),
  ('act-005', 'task-assigned', 'info', 'Memory optimization started', 'Orchestrator began parallel task scheduling optimization', 'agent', 'agent-004', 'Orchestrator', 'proj-002', 'agent-004', '2026-03-15T14:00:00Z', '{}', 1, 0, 0),
  ('act-006', 'agent-completed', 'success', 'Playlist generation done', 'Music Curator finished generating 50 lo-fi playlists', 'agent', 'agent-006', 'Music Curator', 'proj-003', 'agent-006', '2026-03-14T20:00:00Z', '{}', 1, 0, 0),
  ('act-007', 'project-created', 'info', 'Control Center project created', 'New project initialized for the Jarvis dashboard', 'user', NULL, 'Avery', 'proj-004', NULL, '2026-02-18T09:00:00Z', '{}', 1, 0, 0),
  ('act-008', 'approval-requested', 'warning', 'Schema migration approval needed', 'API Designer requests permission to run database migration', 'agent', 'agent-003', 'API Designer', 'proj-001', 'agent-003', '2026-03-15T15:00:00Z', '{}', 0, 1, 0);

-- Pending Approvals
INSERT OR IGNORE INTO pending_approvals (id, approval_type, title, description, agent_id, agent_name, project_id, requested_at, expires_at, status, metadata) VALUES
  ('appr-001', 'schema-migration', 'Database Schema Migration v2', 'Agent wants to add 3 new tables and modify 2 existing columns for the v2 API endpoints. This is a breaking change.', 'agent-003', 'API Designer', 'proj-001', '2026-03-15T15:00:00Z', '2026-03-16T15:00:00Z', 'pending', '{"tables_added":3,"columns_modified":2}'),
  ('appr-002', 'deploy', 'Production Deploy - OpenClaw UI', 'Frontend Builder wants to deploy the latest build to production. 142 tests passing, no regressions detected.', 'agent-001', 'Frontend Builder', 'proj-001', '2026-03-15T16:30:00Z', '2026-03-16T16:30:00Z', 'pending', '{"version":"2.1.0","tests_passing":142}');

-- Conversations
INSERT OR IGNORE INTO conversations (id, agent_id, project_id, started_at, last_message_at, message_count, is_archived, tags) VALUES
  ('conv-001', 'agent-001', 'proj-001', '2026-03-15T12:00:00Z', '2026-03-15T16:30:00Z', 24, 0, '["ui","components"]'),
  ('conv-002', 'agent-004', 'proj-002', '2026-03-15T08:00:00Z', '2026-03-15T16:00:00Z', 45, 0, '["scheduling","optimization"]');

-- Messages (sample)
INSERT OR IGNORE INTO messages (id, conversation_id, role, content, timestamp, metadata) VALUES
  ('msg-001', 'conv-001', 'user', 'Build a glass morphism component library matching the design spec', '2026-03-15T12:00:00Z', '{}'),
  ('msg-002', 'conv-001', 'assistant', 'I''ll create the following components: GlassPanel, GlassCard, GlassButton, StatusIndicator, SearchInput, EmptyState, and LoadingSpinner. Starting with the base glass panel.', '2026-03-15T12:01:00Z', '{}'),
  ('msg-003', 'conv-001', 'assistant', 'GlassPanel complete with 3 variants (default, deep, subtle). Moving to GlassCard with header/footer slots.', '2026-03-15T13:30:00Z', '{}'),
  ('msg-004', 'conv-002', 'user', 'Optimize the agent scheduling to support parallel task execution', '2026-03-15T08:00:00Z', '{}'),
  ('msg-005', 'conv-002', 'assistant', 'Analyzing current sequential scheduler. I''ll implement a DAG-based task graph with topological sorting for maximum parallelism while respecting dependencies.', '2026-03-15T08:02:00Z', '{}');
