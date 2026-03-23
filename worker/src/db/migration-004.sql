-- Add teams_enabled column to projects for agent teams support
ALTER TABLE projects ADD COLUMN teams_enabled INTEGER NOT NULL DEFAULT 0;
