/**
 * Automation Parser — Unit Tests
 *
 * Tests intent detection, tool call parsing, system prompt generation,
 * and result formatting.
 */

import { describe, it, expect } from 'bun:test';
import {
  detectIntent,
  parseToolCalls,
  getAutomationSystemPrompt,
  formatResults,
  TOOL_DEFINITIONS,
  type ActionExecutionResult,
} from './automation-parser';

// ─── Intent Detection ────────────────────────────────────────────────

describe('detectIntent', () => {
  it('detects "Open VS Code" as launchApp', () => {
    const result = detectIntent('Open VS Code');
    expect(result.isAutomation).toBe(true);
    expect(result.actions.length).toBeGreaterThanOrEqual(1);
    const launch = result.actions.find((a) => a.action === 'launchApp');
    expect(launch).toBeDefined();
    expect(launch!.params.appName).toBe('Visual Studio Code');
  });

  it('detects "launch Calculator" as launchApp', () => {
    const result = detectIntent('launch Calculator');
    expect(result.isAutomation).toBe(true);
    const launch = result.actions.find((a) => a.action === 'launchApp');
    expect(launch).toBeDefined();
    expect(launch!.params.appName).toBe('Calculator');
  });

  it('detects "open Terminal" as launchApp', () => {
    const result = detectIntent('open Terminal');
    expect(result.isAutomation).toBe(true);
    const launch = result.actions.find((a) => a.action === 'launchApp');
    expect(launch).toBeDefined();
    expect(launch!.params.appName).toBe('Terminal');
  });

  it('detects "run `npm start`" as runTerminalCommand', () => {
    const result = detectIntent('run `npm start`');
    expect(result.isAutomation).toBe(true);
    const cmd = result.actions.find((a) => a.action === 'runTerminalCommand');
    expect(cmd).toBeDefined();
    expect(cmd!.params.command).toBe('npm start');
  });

  it('detects "execute command \"git status\"" as runTerminalCommand', () => {
    const result = detectIntent('execute command "git status"');
    expect(result.isAutomation).toBe(true);
    const cmd = result.actions.find((a) => a.action === 'runTerminalCommand');
    expect(cmd).toBeDefined();
    expect(cmd!.params.command).toBe('git status');
  });

  it('detects "run npm start" as runTerminalCommand', () => {
    const result = detectIntent('run npm start');
    expect(result.isAutomation).toBe(true);
    const cmd = result.actions.find((a) => a.action === 'runTerminalCommand');
    expect(cmd).toBeDefined();
    expect(cmd!.params.command).toContain('npm');
  });

  it('detects "take a screenshot" as takeScreenshot', () => {
    const result = detectIntent('take a screenshot');
    expect(result.isAutomation).toBe(true);
    expect(result.actions[0].action).toBe('takeScreenshot');
  });

  it('detects "capture screenshot" as takeScreenshot', () => {
    const result = detectIntent('capture screenshot');
    expect(result.isAutomation).toBe(true);
    expect(result.actions[0].action).toBe('takeScreenshot');
  });

  it('detects "what\'s open" as getWindowList', () => {
    const result = detectIntent("what's open");
    expect(result.isAutomation).toBe(true);
    expect(result.actions[0].action).toBe('getWindowList');
  });

  it('detects "list open windows" as getWindowList', () => {
    const result = detectIntent('list open windows');
    expect(result.isAutomation).toBe(true);
    expect(result.actions[0].action).toBe('getWindowList');
  });

  it('detects "show me all open apps" as getWindowList', () => {
    const result = detectIntent('show me all open apps');
    expect(result.isAutomation).toBe(true);
    expect(result.actions[0].action).toBe('getWindowList');
  });

  it('detects "what\'s the current app" as getActiveApp', () => {
    const result = detectIntent("what's the active app");
    expect(result.isAutomation).toBe(true);
    expect(result.actions[0].action).toBe('getActiveApp');
  });

  it('detects "which app am I using" as getActiveApp', () => {
    const result = detectIntent('which app am I using');
    expect(result.isAutomation).toBe(true);
    expect(result.actions[0].action).toBe('getActiveApp');
  });

  it('detects "switch to Safari" as focusWindow', () => {
    const result = detectIntent('switch to Safari');
    expect(result.isAutomation).toBe(true);
    const focus = result.actions.find((a) => a.action === 'focusWindow');
    expect(focus).toBeDefined();
    expect(focus!.params.appName).toBe('Safari');
  });

  it('detects "move ~/file.txt to ~/projects/" as moveFile', () => {
    const result = detectIntent('move ~/file.txt to ~/projects/');
    expect(result.isAutomation).toBe(true);
    const mv = result.actions.find((a) => a.action === 'moveFile');
    expect(mv).toBeDefined();
    expect(mv!.params.source).toBe('~/file.txt');
    expect(mv!.params.destination).toBe('~/projects/');
  });

  it('detects "type \'hello world\'" as typeText', () => {
    const result = detectIntent("type 'hello world'");
    expect(result.isAutomation).toBe(true);
    const t = result.actions.find((a) => a.action === 'typeText');
    expect(t).toBeDefined();
    expect(t!.params.text).toBe('hello world');
  });

  it('detects "press cmd+s" as pressKey', () => {
    const result = detectIntent('press cmd+s');
    expect(result.isAutomation).toBe(true);
    const pk = result.actions.find((a) => a.action === 'pressKey');
    expect(pk).toBeDefined();
    expect(pk!.params.key).toBe('s');
    expect(pk!.params.modifiers).toEqual(['cmd']);
  });

  it('returns isAutomation=false for non-automation messages', () => {
    expect(detectIntent('hello').isAutomation).toBe(false);
    expect(detectIntent('what is the weather today?').isAutomation).toBe(false);
    expect(detectIntent('tell me a joke').isAutomation).toBe(false);
    expect(detectIntent('how do I use React hooks?').isAutomation).toBe(false);
  });

  it('returns confidence >= 0.8 for detected intents', () => {
    const result = detectIntent('Open Safari');
    for (const action of result.actions) {
      expect(action.confidence).toBeGreaterThanOrEqual(0.8);
    }
  });
});

// ─── Tool Call Parsing ───────────────────────────────────────────────

describe('parseToolCalls', () => {
  it('parses a single tool_call block', () => {
    const response = `I'll open that for you.\n\n\`\`\`tool_call\n{"action": "launchApp", "params": {"appName": "Calculator"}}\n\`\`\``;
    const actions = parseToolCalls(response);
    expect(actions.length).toBe(1);
    expect(actions[0].action).toBe('launchApp');
    expect(actions[0].params.appName).toBe('Calculator');
    expect(actions[0].confidence).toBe(1.0);
  });

  it('parses multiple tool_call blocks', () => {
    const response = `Opening Terminal and running the command.\n\n\`\`\`tool_call\n{"action": "launchApp", "params": {"appName": "Terminal"}}\n\`\`\`\n\n\`\`\`tool_call\n{"action": "runTerminalCommand", "params": {"command": "npm start"}}\n\`\`\``;
    const actions = parseToolCalls(response);
    expect(actions.length).toBe(2);
    expect(actions[0].action).toBe('launchApp');
    expect(actions[1].action).toBe('runTerminalCommand');
  });

  it('ignores invalid JSON in tool_call blocks', () => {
    const response = `\`\`\`tool_call\n{invalid json}\n\`\`\``;
    const actions = parseToolCalls(response);
    expect(actions.length).toBe(0);
  });

  it('ignores tool_call blocks with unknown actions', () => {
    const response = `\`\`\`tool_call\n{"action": "destroyEverything", "params": {}}\n\`\`\``;
    const actions = parseToolCalls(response);
    expect(actions.length).toBe(0);
  });

  it('returns empty array when no tool_call blocks', () => {
    const response = 'Just a regular response with no automation.';
    const actions = parseToolCalls(response);
    expect(actions.length).toBe(0);
  });

  it('handles tool_call with missing params gracefully', () => {
    const response = `\`\`\`tool_call\n{"action": "getWindowList"}\n\`\`\``;
    const actions = parseToolCalls(response);
    expect(actions.length).toBe(1);
    expect(actions[0].params).toEqual({});
  });
});

// ─── System Prompt ───────────────────────────────────────────────────

describe('getAutomationSystemPrompt', () => {
  it('returns a non-empty string', () => {
    const prompt = getAutomationSystemPrompt();
    expect(prompt.length).toBeGreaterThan(100);
  });

  it('includes all 13 automation function names', () => {
    const prompt = getAutomationSystemPrompt();
    const functionNames = Object.keys(TOOL_DEFINITIONS.reduce((acc, t) => ({ ...acc, [t.name]: true }), {}));
    for (const name of functionNames) {
      expect(prompt).toContain(name);
    }
  });

  it('includes the tool_call format instruction', () => {
    const prompt = getAutomationSystemPrompt();
    expect(prompt).toContain('tool_call');
    expect(prompt).toContain('action');
  });

  it('mentions safety/dangerous commands', () => {
    const prompt = getAutomationSystemPrompt();
    expect(prompt).toContain('Dangerous');
  });
});

// ─── Tool Definitions ────────────────────────────────────────────────

describe('TOOL_DEFINITIONS', () => {
  it('has 13 tool definitions', () => {
    expect(TOOL_DEFINITIONS.length).toBe(13);
  });

  it('each tool has name, description, parameters, and required', () => {
    for (const tool of TOOL_DEFINITIONS) {
      expect(tool.name).toBeTruthy();
      expect(tool.description).toBeTruthy();
      expect(typeof tool.parameters).toBe('object');
      expect(Array.isArray(tool.required)).toBe(true);
    }
  });

  it('required fields are a subset of parameter names', () => {
    for (const tool of TOOL_DEFINITIONS) {
      const paramNames = Object.keys(tool.parameters);
      for (const req of tool.required) {
        expect(paramNames).toContain(req);
      }
    }
  });
});

// ─── Format Results ──────────────────────────────────────────────────

describe('formatResults', () => {
  it('formats successful results', () => {
    const results: ActionExecutionResult[] = [
      { action: 'launchApp', params: { appName: 'Calculator' }, result: { success: true, result: 'Launched Calculator' } },
    ];
    const formatted = formatResults(results);
    expect(formatted).toContain('Launched Calculator');
  });

  it('formats failed results', () => {
    const results: ActionExecutionResult[] = [
      { action: 'launchApp', params: { appName: 'NonExistent' }, result: { success: false, error: 'App not found' } },
    ];
    const formatted = formatResults(results);
    expect(formatted).toContain('Failed');
    expect(formatted).toContain('App not found');
  });

  it('formats multiple results', () => {
    const results: ActionExecutionResult[] = [
      { action: 'launchApp', params: { appName: 'Terminal' }, result: { success: true, result: 'Launched Terminal' } },
      { action: 'runTerminalCommand', params: { command: 'echo hi' }, result: { success: true, result: { stdout: 'hi', stderr: '', exitCode: 0 } } },
    ];
    const formatted = formatResults(results);
    expect(formatted).toContain('Launched Terminal');
    expect(formatted).toContain('stdout');
  });
});
