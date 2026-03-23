-- Add system_prompt and skills columns to agents
ALTER TABLE agents ADD COLUMN system_prompt TEXT DEFAULT '';
ALTER TABLE agents ADD COLUMN skills TEXT DEFAULT '[]';
