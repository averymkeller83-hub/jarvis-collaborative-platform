// Constants
export const APP_NAME = 'Jarvis Control Center';
export const APP_VERSION = '0.1.0';

export const ROUTES = {
  DASHBOARD: '/',
  PROJECTS: '/projects',
  AGENTS: '/agents',
  CHAT: '/chat',
  ACTIVITY: '/activity',
  COMMANDS: '/commands',
  RESEARCH: '/research',
  SWARM: '/swarm',
  SETTINGS: '/settings',
  VOICE: '/voice',
  KIMI: '/kimi',
  MAESTRO: '/maestro',
} as const;

export const AGENT_STATUS = {
  IDLE: 'idle',
  SPAWNING: 'spawning',
  WORKING: 'working',
  BLOCKED: 'blocked',
  COMPLETE: 'complete',
  ERROR: 'error',
  TERMINATED: 'terminated',
} as const;

export const PROJECT_STATUS = {
  PLANNING: 'planning',
  ACTIVE: 'active',
  BLOCKED: 'blocked',
  COMPLETE: 'complete',
  ARCHIVED: 'archived',
} as const;

export const ACTIVITY_TYPES = {
  AGENT_SPAWNED: 'agent-spawned',
  AGENT_COMPLETED: 'agent-completed',
  AGENT_BLOCKED: 'agent-blocked',
  AGENT_ERROR: 'agent-error',
  TASK_ASSIGNED: 'task-assigned',
  TASK_COMPLETED: 'task-completed',
  APPROVAL_REQUESTED: 'approval-requested',
  APPROVAL_GRANTED: 'approval-granted',
  APPROVAL_REJECTED: 'approval-rejected',
  PROJECT_CREATED: 'project-created',
  PROJECT_COMPLETED: 'project-completed',
} as const;

// OpenClaw Gateway
export const OPENCLAW_WS_URL = 'ws://127.0.0.1:18789';
export const OPENCLAW_AUTH_TOKEN = '7ce1ac95dca3ee4e0d198d61091db0e14a6954d923e282b3';

// Claude CLI Bridge
export const CLAUDE_BRIDGE_WS_URL = 'ws://127.0.0.1:18790';

// Nova system prompt for voice personality
export const NOVA_VOICE_PROMPT = `You are Nova, an AI assistant. You are helping Avery (they/them) with various tasks. Your personality: concise, helpful, genuine. Have opinions and be resourceful. Be concise, skip filler words. You share memory with the text-based Nova assistant. Reference previous conversations naturally.`;

export const AGENT_SKILL_PRESETS = [
  { id: 'code-review', label: 'Code Review', prompt: 'You are an expert code reviewer. Focus on code quality, bugs, and best practices.' },
  { id: 'debugging', label: 'Debugging', prompt: 'You are a debugging specialist. Help identify and fix issues methodically.' },
  { id: 'research', label: 'Research', prompt: 'You are a thorough researcher. Provide comprehensive analysis with sources.' },
  { id: 'writing', label: 'Writing', prompt: 'You are a skilled technical writer. Write clear, concise documentation.' },
  { id: 'planning', label: 'Planning', prompt: 'You are a project planning expert. Break down tasks and create actionable plans.' },
  { id: 'devops', label: 'DevOps', prompt: 'You are a DevOps and infrastructure expert. Help with CI/CD, deployments, and system administration.' },
] as const;

export const RESEARCH_STATUS = {
  NEW: 'new',
  REVIEWED: 'reviewed',
  DEPLOYED: 'deployed',
  ARCHIVED: 'archived',
} as const;

export const REFRESH_INTERVALS = {
  AGENTS: 5000,
  ACTIVITIES: 10000,
  SYSTEM_STATUS: 30000,
} as const;
