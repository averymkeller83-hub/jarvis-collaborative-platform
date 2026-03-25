/**
 * Desktop Automation Module — Unit Tests
 *
 * Tests the safety layer, path validation, and command execution logic.
 * AppleScript/UI automation functions are tested via integration (Phase 06 task 5).
 */

import { describe, it, expect, beforeEach } from 'bun:test';
import {
  isDangerousCommand,
  getPendingConfirmations,
  approveConfirmation,
  denyConfirmation,
  launchApp,
  runTerminalCommand,
  moveFile,
  listFiles,
  readFile,
  writeFile,
  getActiveApp,
  getWindowList,
  takeScreenshot,
  executeAction,
  AUTOMATION_FUNCTIONS,
} from './desktop-automation';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';

const HOME = process.env.HOME || '/tmp';
const TEST_DIR = join(HOME, '.jarvis-test-automation');

// ─── Safety Layer Tests ──────────────────────────────────────────────

describe('isDangerousCommand', () => {
  it('flags rm -rf as dangerous', () => {
    expect(isDangerousCommand('rm -rf /tmp/test')).toBe(true);
  });

  it('flags sudo as dangerous', () => {
    expect(isDangerousCommand('sudo apt install something')).toBe(true);
  });

  it('flags shutdown as dangerous', () => {
    expect(isDangerousCommand('shutdown -h now')).toBe(true);
  });

  it('flags killall as dangerous', () => {
    expect(isDangerousCommand('killall Finder')).toBe(true);
  });

  it('flags defaults delete as dangerous', () => {
    expect(isDangerousCommand('defaults delete com.apple.dock')).toBe(true);
  });

  it('allows safe commands', () => {
    expect(isDangerousCommand('echo hello')).toBe(false);
    expect(isDangerousCommand('ls -la')).toBe(false);
    expect(isDangerousCommand('cat file.txt')).toBe(false);
    expect(isDangerousCommand('npm start')).toBe(false);
    expect(isDangerousCommand('git status')).toBe(false);
  });
});

describe('pendingConfirmations', () => {
  it('queues dangerous terminal commands for confirmation', async () => {
    const result = await runTerminalCommand('rm -rf /tmp/something');
    expect(result.success).toBe(false);
    expect(result.error).toContain('confirmation');
    expect((result.result as any).confirmationRequired).toBe(true);

    const pending = getPendingConfirmations();
    expect(pending.length).toBeGreaterThan(0);

    const id = (result.result as any).confirmationId;
    expect(denyConfirmation(id)).toBe(true);
  });

  it('approve returns the confirmation item', async () => {
    const result = await runTerminalCommand('sudo rm /etc/hosts');
    const id = (result.result as any).confirmationId;

    const item = approveConfirmation(id);
    expect(item).not.toBeNull();
    expect(item!.command).toBe('sudo rm /etc/hosts');
  });

  it('deny removes from queue', async () => {
    const result = await runTerminalCommand('killall Dock');
    const id = (result.result as any).confirmationId;

    expect(denyConfirmation(id)).toBe(true);
    expect(denyConfirmation(id)).toBe(false); // already removed
  });
});

// ─── Terminal Command Tests ──────────────────────────────────────────

describe('runTerminalCommand', () => {
  it('executes a simple echo command', async () => {
    const result = await runTerminalCommand('echo hello');
    expect(result.success).toBe(true);
    expect((result.result as any).stdout).toBe('hello');
  });

  it('returns stderr on failure', async () => {
    const result = await runTerminalCommand('ls /nonexistent_path_12345');
    expect(result.success).toBe(false);
  });

  it('respects cwd parameter', async () => {
    const result = await runTerminalCommand('pwd', HOME);
    expect(result.success).toBe(true);
    expect((result.result as any).stdout).toContain(HOME.split('/').pop());
  });
});

// ─── File Operations Tests ───────────────────────────────────────────

describe('file operations', () => {
  beforeEach(() => {
    if (existsSync(TEST_DIR)) rmSync(TEST_DIR, { recursive: true });
    mkdirSync(TEST_DIR, { recursive: true });
  });

  it('writeFile creates a file', async () => {
    const path = join(TEST_DIR, 'test.txt');
    const result = await writeFile(path, 'hello world');
    expect(result.success).toBe(true);
    expect(existsSync(path)).toBe(true);
  });

  it('readFile reads back content', async () => {
    const path = join(TEST_DIR, 'read-test.txt');
    writeFileSync(path, 'test content');
    const result = await readFile(path);
    expect(result.success).toBe(true);
    expect(result.result).toBe('test content');
  });

  it('readFile rejects non-existent files', async () => {
    const result = await readFile(join(TEST_DIR, 'nope.txt'));
    expect(result.success).toBe(false);
    expect(result.error).toContain('not found');
  });

  it('listFiles lists directory entries', async () => {
    writeFileSync(join(TEST_DIR, 'a.txt'), 'a');
    mkdirSync(join(TEST_DIR, 'subdir'));
    const result = await listFiles(TEST_DIR);
    expect(result.success).toBe(true);
    const entries = result.result as any[];
    expect(entries.length).toBe(2);
    expect(entries.find((e: any) => e.name === 'a.txt')?.type).toBe('file');
    expect(entries.find((e: any) => e.name === 'subdir')?.type).toBe('directory');
  });

  it('moveFile moves a file', async () => {
    const src = join(TEST_DIR, 'src.txt');
    const dst = join(TEST_DIR, 'dst.txt');
    writeFileSync(src, 'move me');
    const result = await moveFile(src, dst);
    expect(result.success).toBe(true);
    expect(existsSync(dst)).toBe(true);
    expect(existsSync(src)).toBe(false);
  });

  it('rejects paths outside home directory', async () => {
    const result = await readFile('/etc/passwd');
    expect(result.success).toBe(false);
    expect(result.error).toContain('outside home directory');
  });

  // Cleanup
  afterAll(() => {
    if (existsSync(TEST_DIR)) rmSync(TEST_DIR, { recursive: true });
  });
});

// ─── AUTOMATION_FUNCTIONS registry ───────────────────────────────────

describe('AUTOMATION_FUNCTIONS', () => {
  it('has all 13 expected functions', () => {
    const names = Object.keys(AUTOMATION_FUNCTIONS);
    expect(names).toContain('launchApp');
    expect(names).toContain('runTerminalCommand');
    expect(names).toContain('typeText');
    expect(names).toContain('pressKey');
    expect(names).toContain('clickAt');
    expect(names).toContain('moveFile');
    expect(names).toContain('listFiles');
    expect(names).toContain('readFile');
    expect(names).toContain('writeFile');
    expect(names).toContain('getActiveApp');
    expect(names).toContain('getWindowList');
    expect(names).toContain('focusWindow');
    expect(names).toContain('takeScreenshot');
    expect(names.length).toBe(13);
  });

  it('each function has description and params', () => {
    for (const [name, entry] of Object.entries(AUTOMATION_FUNCTIONS)) {
      expect(entry.description).toBeTruthy();
      expect(Array.isArray(entry.params)).toBe(true);
    }
  });
});

// ─── executeAction dispatcher ────────────────────────────────────────

describe('executeAction', () => {
  it('dispatches echo via runTerminalCommand', async () => {
    const result = await executeAction('runTerminalCommand', { command: 'echo dispatch-test' });
    expect(result.success).toBe(true);
    expect((result.result as any).stdout).toBe('dispatch-test');
  });

  it('returns error for unknown action', async () => {
    const result = await executeAction('nonExistent' as any, {});
    expect(result.success).toBe(false);
    expect(result.error).toContain('Unknown');
  });
});

// ─── Import for afterAll ─────────────────────────────────────────────
import { afterAll } from 'bun:test';
