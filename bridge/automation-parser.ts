/**
 * Automation Command Parser
 *
 * Takes natural language commands and maps them to desktop automation functions.
 * Provides a tool-use system prompt for Claude and detects automation intent
 * from user messages.
 */

import {
  executeAction,
  AUTOMATION_FUNCTIONS,
  type AutomationFunctionName,
  type AutomationResult,
} from './desktop-automation';

// ─── Types ───────────────────────────────────────────────────────────

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, ToolParameter>;
  required: string[];
}

interface ToolParameter {
  type: string;
  description: string;
  items?: { type: string };
  properties?: Record<string, { type: string; description: string }>;
}

export interface ParsedAction {
  action: AutomationFunctionName;
  params: Record<string, unknown>;
  confidence: number;
}

export interface ParserResult {
  isAutomation: boolean;
  actions: ParsedAction[];
}

export interface ActionExecutionResult {
  action: AutomationFunctionName;
  params: Record<string, unknown>;
  result: AutomationResult;
}

// ─── Tool Definitions for Claude ─────────────────────────────────────

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: 'launchApp',
    description: 'Open a macOS application by name. Examples: "Visual Studio Code", "Calculator", "Safari", "Terminal".',
    parameters: {
      appName: { type: 'string', description: 'The application name to launch' },
    },
    required: ['appName'],
  },
  {
    name: 'runTerminalCommand',
    description: 'Execute a shell command in the terminal and return the output. Use for commands like npm start, git status, etc.',
    parameters: {
      command: { type: 'string', description: 'The shell command to execute' },
      cwd: { type: 'string', description: 'Working directory for the command (optional)' },
    },
    required: ['command'],
  },
  {
    name: 'typeText',
    description: 'Type text using keyboard simulation. The text will be typed into whatever application is currently focused.',
    parameters: {
      text: { type: 'string', description: 'The text to type' },
    },
    required: ['text'],
  },
  {
    name: 'pressKey',
    description: 'Press a keyboard shortcut. Supports modifiers: cmd, shift, alt/option, ctrl. Examples: key="s" modifiers=["cmd"] for Cmd+S.',
    parameters: {
      key: { type: 'string', description: 'The key to press (e.g., "s", "return", "tab", "escape")' },
      modifiers: { type: 'array', description: 'Modifier keys: "cmd", "shift", "alt", "ctrl"', items: { type: 'string' } },
    },
    required: ['key'],
  },
  {
    name: 'clickAt',
    description: 'Click at specific screen coordinates using mouse simulation.',
    parameters: {
      x: { type: 'number', description: 'X coordinate on screen' },
      y: { type: 'number', description: 'Y coordinate on screen' },
    },
    required: ['x', 'y'],
  },
  {
    name: 'moveFile',
    description: 'Move or rename a file or directory. Paths must be within the user home directory.',
    parameters: {
      source: { type: 'string', description: 'Source file path' },
      destination: { type: 'string', description: 'Destination file path or directory' },
    },
    required: ['source', 'destination'],
  },
  {
    name: 'listFiles',
    description: 'List the contents of a directory, showing files and subdirectories.',
    parameters: {
      directory: { type: 'string', description: 'Directory path to list' },
    },
    required: ['directory'],
  },
  {
    name: 'readFile',
    description: 'Read the contents of a text file. Max 1MB.',
    parameters: {
      path: { type: 'string', description: 'File path to read' },
    },
    required: ['path'],
  },
  {
    name: 'writeFile',
    description: 'Write content to a file. Creates parent directories if needed. Paths must be within the user home directory.',
    parameters: {
      path: { type: 'string', description: 'File path to write to' },
      content: { type: 'string', description: 'Content to write' },
    },
    required: ['path', 'content'],
  },
  {
    name: 'getActiveApp',
    description: 'Get the name of the currently focused/active macOS application.',
    parameters: {},
    required: [],
  },
  {
    name: 'getWindowList',
    description: 'List all open windows across all applications, showing app names and window titles.',
    parameters: {},
    required: [],
  },
  {
    name: 'focusWindow',
    description: 'Bring a specific application window to the front and focus it.',
    parameters: {
      appName: { type: 'string', description: 'Name of the application to focus' },
      windowTitle: { type: 'string', description: 'Specific window title to focus (optional)' },
    },
    required: ['appName'],
  },
  {
    name: 'takeScreenshot',
    description: 'Capture a screenshot of the entire screen or a specific region. Saves to ~/Desktop/screenshots/.',
    parameters: {
      region: {
        type: 'object',
        description: 'Optional region to capture: { x, y, w, h }',
        properties: {
          x: { type: 'number', description: 'X coordinate' },
          y: { type: 'number', description: 'Y coordinate' },
          w: { type: 'number', description: 'Width' },
          h: { type: 'number', description: 'Height' },
        },
      },
    },
    required: [],
  },
];

// ─── System Prompt Fragment ──────────────────────────────────────────

/**
 * Returns a system prompt fragment describing JARVIS's desktop automation
 * capabilities. Append this to the main JARVIS system prompt.
 */
export function getAutomationSystemPrompt(): string {
  const toolList = TOOL_DEFINITIONS.map((t) => {
    const params = Object.entries(t.parameters)
      .map(([name, p]) => {
        const req = t.required.includes(name) ? '' : ' (optional)';
        return `    - ${name}: ${p.description}${req}`;
      })
      .join('\n');
    return `  - **${t.name}**: ${t.description}${params ? '\n' + params : ''}`;
  }).join('\n');

  return `## Desktop Automation

You have direct control over the macOS desktop. When the user asks you to perform a desktop action, respond with a JSON tool call block. Use the following format in your response:

\`\`\`tool_call
{"action": "<function_name>", "params": {<parameters>}}
\`\`\`

You may include multiple tool_call blocks for multi-step actions. Always explain what you're doing before executing.

### Available Actions:
${toolList}

### Safety
- Dangerous commands (rm -rf, sudo, shutdown, killall, etc.) require user confirmation before execution.
- File operations are restricted to the user's home directory.
- Always confirm destructive actions with the user first.`;
}

// ─── Intent Detection ────────────────────────────────────────────────

/** Patterns that suggest the user wants a desktop automation action */
const INTENT_PATTERNS: { pattern: RegExp; action: AutomationFunctionName; extractor: (match: RegExpMatchArray, input: string) => Record<string, unknown> }[] = [
  // Window list / what's open — must come before generic app patterns
  {
    pattern: /\b(?:what(?:'s| is)\s+open|list\s+(?:all\s+)?(?:open\s+)?(?:windows|apps)|show\s+(?:me\s+)?(?:all\s+)?(?:open\s+)?(?:windows|apps|applications))/i,
    action: 'getWindowList',
    extractor: () => ({}),
  },
  // Active app — must come before generic app patterns
  {
    pattern: /\b(?:what(?:'s| is)\s+(?:the\s+)?(?:current|active|focused)\s+(?:app|application|window)|which\s+app\s+(?:is|am\s+I)\s+(?:in|using))/i,
    action: 'getActiveApp',
    extractor: () => ({}),
  },
  // Named app launching (specific apps with aliases) — before generic
  {
    pattern: /\b(?:open|launch|start)\s+(?:up\s+)?(?:the\s+)?(VS\s*Code|Visual\s+Studio\s+Code|Terminal|Safari|Chrome|Firefox|Finder|Calculator|Notes|Slack|Discord|Spotify|iTerm|Xcode)/i,
    action: 'launchApp',
    extractor: (m) => {
      const aliases: Record<string, string> = {
        'vs code': 'Visual Studio Code',
        'vscode': 'Visual Studio Code',
        'iterm': 'iTerm',
      };
      const name = m[1].trim();
      return { appName: aliases[name.toLowerCase()] || name };
    },
  },
  // Generic app launching
  {
    pattern: /\b(?:open|launch|start|run)\s+(?:the\s+)?(?:app\s+)?["']?([A-Za-z\s]+?)["']?\s*(?:app(?:lication)?)?$/i,
    action: 'launchApp',
    extractor: (m) => ({ appName: m[1].trim() }),
  },
  // Terminal commands
  {
    pattern: /\b(?:run|execute)\s+(?:the\s+)?(?:command\s+)?[`"](.+?)[`"]\s*(?:in\s+(?:the\s+)?terminal)?/i,
    action: 'runTerminalCommand',
    extractor: (m) => ({ command: m[1] }),
  },
  {
    pattern: /\b(?:run|execute)\s+(?:the\s+)?(?:command\s+)?(npm\s+\S+|git\s+\S+|bun\s+\S+|yarn\s+\S+|pnpm\s+\S+|node\s+\S+)/i,
    action: 'runTerminalCommand',
    extractor: (m) => ({ command: m[1] }),
  },
  // Screenshot
  {
    pattern: /\b(?:take|capture|grab|snap)\s+(?:a\s+)?screenshot/i,
    action: 'takeScreenshot',
    extractor: () => ({}),
  },
  // Focus window
  {
    pattern: /\b(?:switch\s+to|focus|bring\s+up|go\s+to)\s+(?:the\s+)?["']?([A-Za-z\s]+?)["']?$/i,
    action: 'focusWindow',
    extractor: (m) => ({ appName: m[1].trim() }),
  },
  // Move file
  {
    pattern: /\b(?:move|rename)\s+(?:the\s+)?(?:file\s+)?["']?([^\s"']+)["']?\s+(?:to|into)\s+["']?([^\s"']+)["']?/i,
    action: 'moveFile',
    extractor: (m) => ({ source: m[1], destination: m[2] }),
  },
  // List files
  {
    pattern: /\b(?:list|show|what(?:'s| is)\s+in)\s+(?:the\s+)?(?:files\s+(?:in|of)\s+)?["']?([~\/][^\s"']+)["']?/i,
    action: 'listFiles',
    extractor: (m) => ({ directory: m[1] }),
  },
  // Type text
  {
    pattern: /\b(?:type|enter|input)\s+["'](.+?)["']/i,
    action: 'typeText',
    extractor: (m) => ({ text: m[1] }),
  },
  // Press key
  {
    pattern: /\b(?:press|hit)\s+(?:the\s+)?(?:(cmd|command|ctrl|control|alt|option|shift)\s*\+\s*)?([\w]+)/i,
    action: 'pressKey',
    extractor: (m) => {
      const modifiers = m[1] ? [m[1].toLowerCase()] : undefined;
      return { key: m[2].toLowerCase(), modifiers };
    },
  },
];

/**
 * Detect whether a user message implies a desktop automation action.
 * Returns parsed actions with confidence scores.
 */
export function detectIntent(message: string): ParserResult {
  const actions: ParsedAction[] = [];

  for (const { pattern, action, extractor } of INTENT_PATTERNS) {
    const match = message.match(pattern);
    if (match) {
      actions.push({
        action,
        params: extractor(match, message),
        confidence: 0.8,
      });
    }
  }

  return {
    isAutomation: actions.length > 0,
    actions,
  };
}

// ─── Tool Call Parsing ───────────────────────────────────────────────

/** Regex to extract tool_call JSON blocks from Claude's response */
const TOOL_CALL_REGEX = /```tool_call\s*\n?([\s\S]*?)```/g;

/**
 * Parse tool_call blocks from Claude's response text.
 * These are structured JSON blocks that Claude emits when it decides
 * to perform an automation action.
 */
export function parseToolCalls(response: string): ParsedAction[] {
  const actions: ParsedAction[] = [];
  let match: RegExpExecArray | null;

  TOOL_CALL_REGEX.lastIndex = 0;
  while ((match = TOOL_CALL_REGEX.exec(response)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (parsed.action && isValidAction(parsed.action)) {
        actions.push({
          action: parsed.action as AutomationFunctionName,
          params: parsed.params || {},
          confidence: 1.0,
        });
      }
    } catch {
      // Skip malformed JSON blocks
    }
  }

  return actions;
}

/**
 * Check if an action name is a valid automation function.
 */
function isValidAction(action: string): action is AutomationFunctionName {
  return action in AUTOMATION_FUNCTIONS;
}

// ─── Execution ───────────────────────────────────────────────────────

/**
 * Execute a list of parsed actions sequentially and return all results.
 */
export async function executeActions(actions: ParsedAction[]): Promise<ActionExecutionResult[]> {
  const results: ActionExecutionResult[] = [];

  for (const { action, params } of actions) {
    const result = await executeAction(action, params);
    results.push({ action, params, result });
  }

  return results;
}

/**
 * Format action results into a human-readable string for JARVIS to relay.
 */
export function formatResults(results: ActionExecutionResult[]): string {
  return results
    .map((r) => {
      const desc = AUTOMATION_FUNCTIONS[r.action]?.description || r.action;
      if (r.result.success) {
        const detail = typeof r.result.result === 'string'
          ? r.result.result
          : JSON.stringify(r.result.result);
        return `${desc}: ${detail}`;
      }
      return `${desc}: Failed — ${r.result.error}`;
    })
    .join('\n');
}

// ─── Full Pipeline ───────────────────────────────────────────────────

/**
 * Full automation pipeline: detect intent OR parse tool calls from
 * Claude's response, execute actions, and return formatted results.
 *
 * @param input - Either a user message (for intent detection) or Claude's response (for tool call parsing)
 * @param mode - 'intent' to detect from natural language, 'toolcall' to parse Claude's tool_call blocks
 */
export async function processAutomation(
  input: string,
  mode: 'intent' | 'toolcall'
): Promise<{ executed: boolean; results: ActionExecutionResult[]; summary: string }> {
  const actions = mode === 'intent'
    ? detectIntent(input).actions
    : parseToolCalls(input);

  if (actions.length === 0) {
    return { executed: false, results: [], summary: '' };
  }

  const results = await executeActions(actions);
  const summary = formatResults(results);

  return { executed: true, results, summary };
}
