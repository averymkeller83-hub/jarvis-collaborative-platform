/**
 * Desktop Automation — Live macOS Tests
 *
 * These tests exercise the actual automation functions against the running macOS
 * environment. They verify permissions are granted and each function works end-to-end.
 *
 * Requires: Accessibility permission for the terminal/IDE running the tests.
 * Run: bun test desktop-automation-live.test.ts
 */

import { describe, test, expect, afterAll } from 'bun:test';
import { existsSync, rmSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import {
  launchApp,
  runTerminalCommand,
  getActiveApp,
  getWindowList,
  takeScreenshot,
  listFiles,
  readFile,
  writeFile,
  moveFile,
  isDangerousCommand,
  getPendingConfirmations,
  approveConfirmation,
  denyConfirmation,
  executeAction,
} from './desktop-automation';
import { detectIntent, parseToolCalls, executeActions, processAutomation } from './automation-parser';

const HOME = process.env.HOME || '/tmp';
const TEST_DIR = join(HOME, '.jarvis-live-test');

// ─── Setup / Cleanup ─────────────────────────────────────────────────

function ensureTestDir() {
  if (!existsSync(TEST_DIR)) mkdirSync(TEST_DIR, { recursive: true });
}

afterAll(() => {
  if (existsSync(TEST_DIR)) rmSync(TEST_DIR, { recursive: true });
  // Clean up any test screenshots
  const screenshotDir = join(HOME, 'Desktop', 'screenshots');
  if (existsSync(screenshotDir)) {
    const { readdirSync } = require('fs');
    for (const f of readdirSync(screenshotDir)) {
      if (f.startsWith('jarvis-screenshot-') && f.includes('live-test-marker')) {
        rmSync(join(screenshotDir, f));
      }
    }
  }
});

// ─── Permission Checks ──────────────────────────────────────────────

describe('macOS Permission Verification', () => {
  test('osascript is available on PATH', async () => {
    const result = await runTerminalCommand('which osascript');
    expect(result.success).toBe(true);
    expect((result.result as any).stdout).toContain('/osascript');
  });

  test('screencapture is available on PATH', async () => {
    const result = await runTerminalCommand('which screencapture');
    expect(result.success).toBe(true);
    expect((result.result as any).stdout).toContain('/screencapture');
  });

  test('System Events is accessible via osascript (Accessibility permission)', async () => {
    const result = await getActiveApp();
    expect(result.success).toBe(true);
    expect(typeof result.result).toBe('string');
    expect((result.result as string).length).toBeGreaterThan(0);
  });
});

// ─── Live Function Tests ─────────────────────────────────────────────

describe('launchApp — live', () => {
  test('launches Calculator successfully', async () => {
    const result = await launchApp('Calculator');
    expect(result.success).toBe(true);
    expect(result.result).toContain('Calculator');

    // Give it a moment, then close it
    await new Promise(r => setTimeout(r, 1000));
    await runTerminalCommand('osascript -e \'tell application "Calculator" to quit\'');
  });

  test('returns error for non-existent app', async () => {
    const result = await launchApp('NonExistentApp12345');
    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
  });
});

describe('runTerminalCommand — live', () => {
  test('echo returns expected output', async () => {
    const result = await runTerminalCommand('echo hello');
    expect(result.success).toBe(true);
    expect((result.result as any).stdout).toBe('hello');
  });

  test('pwd with cwd returns the specified directory', async () => {
    const result = await runTerminalCommand('pwd', HOME);
    expect(result.success).toBe(true);
    expect((result.result as any).stdout).toContain(HOME.split('/').pop());
  });

  test('returns exit code on failure', async () => {
    const result = await runTerminalCommand('ls /nonexistent_dir_jarvis_test');
    expect(result.success).toBe(false);
    expect((result.result as any).exitCode).not.toBe(0);
  });
});

describe('getActiveApp — live', () => {
  test('returns current app name as a non-empty string', async () => {
    const result = await getActiveApp();
    expect(result.success).toBe(true);
    expect(typeof result.result).toBe('string');
    expect((result.result as string).length).toBeGreaterThan(0);
  });
});

describe('getWindowList — live', () => {
  test('returns an array of window info objects', async () => {
    const result = await getWindowList();
    expect(result.success).toBe(true);
    expect(Array.isArray(result.result)).toBe(true);
    // There should be at least one window open (the terminal running this test)
    const windows = result.result as any[];
    if (windows.length > 0) {
      expect(windows[0]).toHaveProperty('app');
      expect(windows[0]).toHaveProperty('title');
    }
  });
});

describe('takeScreenshot — live', () => {
  test('captures a screenshot and saves to disk', async () => {
    const result = await takeScreenshot();
    expect(result.success).toBe(true);
    const info = result.result as { path: string; filename: string };
    expect(info.path).toBeTruthy();
    expect(info.filename).toContain('jarvis-screenshot-');
    expect(existsSync(info.path)).toBe(true);

    // Clean up
    rmSync(info.path);
  });

  test('captures a region screenshot', async () => {
    const result = await takeScreenshot({ x: 0, y: 0, w: 200, h: 200 });
    expect(result.success).toBe(true);
    const info = result.result as { path: string; filename: string };
    expect(existsSync(info.path)).toBe(true);

    // Clean up
    rmSync(info.path);
  });
});

// ─── File Operation Live Tests ───────────────────────────────────────

describe('File operations — live', () => {
  test('writeFile + readFile round-trip', async () => {
    ensureTestDir();
    const filePath = join(TEST_DIR, 'live-test.txt');
    const content = 'JARVIS live test content ' + Date.now();

    const writeResult = await writeFile(filePath, content);
    expect(writeResult.success).toBe(true);

    const readResult = await readFile(filePath);
    expect(readResult.success).toBe(true);
    expect(readResult.result).toBe(content);
  });

  test('listFiles returns directory entries', async () => {
    ensureTestDir();
    writeFileSync(join(TEST_DIR, 'list-a.txt'), 'a');
    mkdirSync(join(TEST_DIR, 'list-subdir'), { recursive: true });

    const result = await listFiles(TEST_DIR);
    expect(result.success).toBe(true);
    const entries = result.result as any[];
    expect(entries.some((e: any) => e.name === 'list-a.txt' && e.type === 'file')).toBe(true);
    expect(entries.some((e: any) => e.name === 'list-subdir' && e.type === 'directory')).toBe(true);
  });

  test('moveFile renames a file', async () => {
    ensureTestDir();
    const src = join(TEST_DIR, 'move-src.txt');
    const dst = join(TEST_DIR, 'move-dst.txt');
    writeFileSync(src, 'move me');

    const result = await moveFile(src, dst);
    expect(result.success).toBe(true);
    expect(existsSync(dst)).toBe(true);
    expect(existsSync(src)).toBe(false);
  });
});

// ─── Safety Layer Live Tests ─────────────────────────────────────────

describe('Safety layer — live', () => {
  test('rm -rf triggers confirmation, does NOT execute', async () => {
    const result = await runTerminalCommand('rm -rf /tmp/jarvis-test-safety');
    expect(result.success).toBe(false);
    expect(result.error).toContain('confirmation');
    const confirmId = (result.result as any).confirmationId;
    expect(confirmId).toBeTruthy();

    // Verify it's in the pending queue
    const pending = getPendingConfirmations();
    expect(pending.some(p => p.id === confirmId)).toBe(true);

    // Deny it
    denyConfirmation(confirmId);
    expect(getPendingConfirmations().some(p => p.id === confirmId)).toBe(false);
  });

  test('sudo triggers confirmation', async () => {
    const result = await runTerminalCommand('sudo echo nope');
    expect(result.success).toBe(false);
    expect((result.result as any).confirmationRequired).toBe(true);
    denyConfirmation((result.result as any).confirmationId);
  });

  test('shutdown triggers confirmation', async () => {
    const result = await runTerminalCommand('shutdown -h now');
    expect(result.success).toBe(false);
    expect((result.result as any).confirmationRequired).toBe(true);
    denyConfirmation((result.result as any).confirmationId);
  });

  test('killall triggers confirmation', async () => {
    const result = await runTerminalCommand('killall Finder');
    expect(result.success).toBe(false);
    expect((result.result as any).confirmationRequired).toBe(true);
    denyConfirmation((result.result as any).confirmationId);
  });

  test('safe commands execute normally', async () => {
    const result = await runTerminalCommand('echo safe_command_test');
    expect(result.success).toBe(true);
    expect((result.result as any).stdout).toBe('safe_command_test');
  });

  test('approve flow: approve returns item, then execute works', async () => {
    // Create a pending dangerous but harmless command
    const result = await runTerminalCommand('sudo echo approved_test');
    const confirmId = (result.result as any).confirmationId;

    const approved = approveConfirmation(confirmId);
    expect(approved).not.toBeNull();
    expect(approved!.command).toBe('sudo echo approved_test');

    // After approval, queue is clean
    expect(approveConfirmation(confirmId)).toBeNull();
  });
});

// ─── Full Pipeline Test ──────────────────────────────────────────────

describe('Full automation pipeline — live', () => {
  test('processAutomation with intent mode for echo', async () => {
    const result = await processAutomation('run "echo pipeline_test"', 'intent');
    expect(result.executed).toBe(true);
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.results[0].result.success).toBe(true);
    expect(result.summary).toContain('pipeline_test');
  });

  test('processAutomation with toolcall mode', async () => {
    const claudeResponse = `\`\`\`tool_call
{"action": "runTerminalCommand", "params": {"command": "echo toolcall_test"}}
\`\`\``;
    const result = await processAutomation(claudeResponse, 'toolcall');
    expect(result.executed).toBe(true);
    expect(result.results[0].result.success).toBe(true);
    expect(result.summary).toContain('toolcall_test');
  });

  test('executeAction dispatcher handles all safe actions', async () => {
    // Test a few via the dispatcher
    const echoResult = await executeAction('runTerminalCommand', { command: 'echo dispatch_live' });
    expect(echoResult.success).toBe(true);

    const activeResult = await executeAction('getActiveApp', {});
    expect(activeResult.success).toBe(true);

    const windowResult = await executeAction('getWindowList', {});
    expect(windowResult.success).toBe(true);
  });
});
