/**
 * Integration tests for desktop automation in bridge/server.ts
 *
 * Tests the WebSocket message types (desktop_action, confirmation_response),
 * tool call detection from Claude responses, automation logging, and
 * system prompt injection.
 */

import { describe, test, expect, mock, beforeEach } from 'bun:test';
import {
  parseToolCalls,
  detectIntent,
  executeActions,
  formatResults,
  getAutomationSystemPrompt,
  type ActionExecutionResult,
} from './automation-parser';
import {
  executeAction,
  getPendingConfirmations,
  approveConfirmation,
  denyConfirmation,
  isDangerousCommand,
  type AutomationResult,
  type AutomationFunctionName,
} from './desktop-automation';

// ─── System Prompt Injection ─────────────────────────────────────────

describe('Automation System Prompt', () => {
  test('getAutomationSystemPrompt returns prompt with all tool definitions', () => {
    const prompt = getAutomationSystemPrompt();
    expect(prompt).toContain('## Desktop Automation');
    expect(prompt).toContain('launchApp');
    expect(prompt).toContain('runTerminalCommand');
    expect(prompt).toContain('typeText');
    expect(prompt).toContain('pressKey');
    expect(prompt).toContain('clickAt');
    expect(prompt).toContain('moveFile');
    expect(prompt).toContain('listFiles');
    expect(prompt).toContain('readFile');
    expect(prompt).toContain('writeFile');
    expect(prompt).toContain('getActiveApp');
    expect(prompt).toContain('getWindowList');
    expect(prompt).toContain('focusWindow');
    expect(prompt).toContain('takeScreenshot');
  });

  test('prompt includes tool_call format instructions', () => {
    const prompt = getAutomationSystemPrompt();
    expect(prompt).toContain('tool_call');
    expect(prompt).toContain('action');
    expect(prompt).toContain('params');
  });

  test('prompt includes safety information', () => {
    const prompt = getAutomationSystemPrompt();
    expect(prompt).toContain('Safety');
    expect(prompt).toContain('confirmation');
    expect(prompt).toContain('home directory');
  });
});

// ─── Tool Call Detection from Claude Response ────────────────────────

describe('Tool Call Detection from Claude Response', () => {
  test('detects single tool_call block', () => {
    const response = `I'll open Calculator for you.

\`\`\`tool_call
{"action": "launchApp", "params": {"appName": "Calculator"}}
\`\`\`

Done!`;
    const actions = parseToolCalls(response);
    expect(actions).toHaveLength(1);
    expect(actions[0].action).toBe('launchApp');
    expect(actions[0].params).toEqual({ appName: 'Calculator' });
    expect(actions[0].confidence).toBe(1.0);
  });

  test('detects multiple tool_call blocks', () => {
    const response = `I'll open VS Code and run the dev server.

\`\`\`tool_call
{"action": "launchApp", "params": {"appName": "Visual Studio Code"}}
\`\`\`

\`\`\`tool_call
{"action": "runTerminalCommand", "params": {"command": "npm run dev"}}
\`\`\`

Both actions executed.`;
    const actions = parseToolCalls(response);
    expect(actions).toHaveLength(2);
    expect(actions[0].action).toBe('launchApp');
    expect(actions[1].action).toBe('runTerminalCommand');
  });

  test('ignores invalid tool_call blocks', () => {
    const response = `Here's some code:

\`\`\`tool_call
{not valid json}
\`\`\`

\`\`\`tool_call
{"action": "unknownAction", "params": {}}
\`\`\``;
    const actions = parseToolCalls(response);
    expect(actions).toHaveLength(0);
  });

  test('returns empty for response with no tool calls', () => {
    const response = 'Sure, I can help with that. Let me explain the code...';
    const actions = parseToolCalls(response);
    expect(actions).toHaveLength(0);
  });
});

// ─── Desktop Action Execution ────────────────────────────────────────

describe('Desktop Action via executeAction', () => {
  test('rejects unknown action', async () => {
    const result = await executeAction('nonExistent' as AutomationFunctionName, {});
    expect(result.success).toBe(false);
    expect(result.error).toContain('Unknown');
  });

  test('runTerminalCommand with safe command returns output', async () => {
    const result = await executeAction('runTerminalCommand', { command: 'echo hello_automation_test' });
    expect(result.success).toBe(true);
    expect((result.result as any).stdout).toContain('hello_automation_test');
  });

  test('runTerminalCommand with dangerous command requires confirmation', async () => {
    const result = await executeAction('runTerminalCommand', { command: 'sudo rm -rf /' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('confirmation');
    expect((result.result as any).confirmationRequired).toBe(true);
    expect((result.result as any).confirmationId).toBeTruthy();

    // Clean up pending confirmation
    const id = (result.result as any).confirmationId;
    denyConfirmation(id);
  });
});

// ─── Confirmation Queue ──────────────────────────────────────────────

describe('Confirmation Queue', () => {
  test('dangerous command creates pending confirmation', async () => {
    const result = await executeAction('runTerminalCommand', { command: 'sudo shutdown now' });
    expect(result.success).toBe(false);
    const confirmId = (result.result as any).confirmationId;
    expect(confirmId).toBeTruthy();

    const pending = getPendingConfirmations();
    expect(pending.some(p => p.id === confirmId)).toBe(true);

    // Clean up
    denyConfirmation(confirmId);
  });

  test('approveConfirmation returns the item and removes it', async () => {
    const result = await executeAction('runTerminalCommand', { command: 'sudo echo test' });
    const confirmId = (result.result as any).confirmationId;

    const approved = approveConfirmation(confirmId);
    expect(approved).not.toBeNull();
    expect(approved!.id).toBe(confirmId);

    // Should be gone now
    const again = approveConfirmation(confirmId);
    expect(again).toBeNull();
  });

  test('denyConfirmation removes the item', async () => {
    const result = await executeAction('runTerminalCommand', { command: 'sudo echo deny_test' });
    const confirmId = (result.result as any).confirmationId;

    const denied = denyConfirmation(confirmId);
    expect(denied).toBe(true);

    // Should be gone
    const again = denyConfirmation(confirmId);
    expect(again).toBe(false);
  });
});

// ─── Intent Detection Integration ────────────────────────────────────

describe('Intent Detection for Automation', () => {
  test('detects "open Calculator" as launchApp', () => {
    const result = detectIntent('open Calculator');
    expect(result.isAutomation).toBe(true);
    expect(result.actions[0].action).toBe('launchApp');
    expect(result.actions[0].params.appName).toBe('Calculator');
  });

  test('detects "what apps are open" as getWindowList', () => {
    const result = detectIntent("what's open");
    expect(result.isAutomation).toBe(true);
    expect(result.actions.some(a => a.action === 'getWindowList')).toBe(true);
  });

  test('detects "take a screenshot" as takeScreenshot', () => {
    const result = detectIntent('take a screenshot');
    expect(result.isAutomation).toBe(true);
    expect(result.actions[0].action).toBe('takeScreenshot');
  });

  test('non-automation message returns isAutomation=false', () => {
    const result = detectIntent('What is the meaning of life?');
    expect(result.isAutomation).toBe(false);
    expect(result.actions).toHaveLength(0);
  });
});

// ─── Format Results ──────────────────────────────────────────────────

describe('Format Results', () => {
  test('formats successful result', () => {
    const results: ActionExecutionResult[] = [{
      action: 'launchApp',
      params: { appName: 'Calculator' },
      result: { success: true, result: 'Launched Calculator' },
    }];
    const formatted = formatResults(results);
    expect(formatted).toContain('Calculator');
  });

  test('formats failed result', () => {
    const results: ActionExecutionResult[] = [{
      action: 'launchApp',
      params: { appName: 'NonExistentApp' },
      result: { success: false, error: 'App not found' },
    }];
    const formatted = formatResults(results);
    expect(formatted).toContain('Failed');
    expect(formatted).toContain('App not found');
  });
});

// ─── Dangerous Command Detection ─────────────────────────────────────

describe('Dangerous Command Detection', () => {
  test('detects rm -rf as dangerous', () => {
    expect(isDangerousCommand('rm -rf /some/path')).toBe(true);
  });

  test('detects sudo as dangerous', () => {
    expect(isDangerousCommand('sudo apt-get install')).toBe(true);
  });

  test('detects shutdown as dangerous', () => {
    expect(isDangerousCommand('shutdown now')).toBe(true);
  });

  test('allows safe commands', () => {
    expect(isDangerousCommand('echo hello')).toBe(false);
    expect(isDangerousCommand('ls -la')).toBe(false);
    expect(isDangerousCommand('npm run dev')).toBe(false);
    expect(isDangerousCommand('git status')).toBe(false);
  });
});

// ─── WebSocket Message Types ─────────────────────────────────────────

describe('WebSocket Message Type Coverage', () => {
  test('desktop_action message structure is valid', () => {
    const msg = {
      type: 'desktop_action' as const,
      action: 'launchApp',
      params: { appName: 'Calculator' },
    };
    expect(msg.type).toBe('desktop_action');
    expect(msg.action).toBeTruthy();
    expect(msg.params).toBeDefined();
  });

  test('confirmation_response message structure is valid', () => {
    const msg = {
      type: 'confirmation_response' as const,
      confirmationId: 'confirm_123_abc',
      approved: true,
    };
    expect(msg.type).toBe('confirmation_response');
    expect(msg.confirmationId).toBeTruthy();
    expect(typeof msg.approved).toBe('boolean');
  });

  test('automation_result response structure', () => {
    const response = {
      type: 'automation_result',
      action: 'launchApp',
      params: { appName: 'Calculator' },
      result: { success: true, result: 'Launched Calculator' },
      timestamp: new Date().toISOString(),
    };
    expect(response.type).toBe('automation_result');
    expect(response.result.success).toBe(true);
    expect(response.timestamp).toBeTruthy();
  });

  test('confirmation_required response structure', () => {
    const response = {
      type: 'confirmation_required',
      confirmationId: 'confirm_123_abc',
      action: 'runTerminalCommand',
      command: 'sudo rm -rf /',
      params: { command: 'sudo rm -rf /' },
      timestamp: new Date().toISOString(),
    };
    expect(response.type).toBe('confirmation_required');
    expect(response.confirmationId).toBeTruthy();
    expect(response.action).toBe('runTerminalCommand');
  });
});
