/**
 * Desktop Automation Module
 *
 * Gives JARVIS the ability to control macOS — launching apps, managing windows,
 * executing terminal commands, manipulating files, simulating keyboard/mouse input.
 *
 * Uses AppleScript via `osascript`, built-in CLI tools (`open`, `screencapture`),
 * and Bun's native APIs. Zero third-party dependencies.
 */

import { join, resolve, normalize } from 'path';
import { existsSync, readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, renameSync, copyFileSync } from 'fs';

// ─── Types ───────────────────────────────────────────────────────────

export interface AutomationResult {
  success: boolean;
  result?: unknown;
  error?: string;
}

export interface WindowInfo {
  app: string;
  title: string;
  position?: { x: number; y: number };
  size?: { w: number; h: number };
}

export interface PendingConfirmation {
  id: string;
  action: string;
  command: string;
  params: Record<string, unknown>;
  timestamp: string;
}

// ─── Safety Layer ────────────────────────────────────────────────────

const DANGEROUS_PATTERNS = [
  /rm\s+(-rf?|--recursive)/i,
  /sudo\s/,
  /shutdown|reboot|halt/,
  /mkfs|fdisk|diskutil\s+erase/,
  />\s*\/dev\//,
  /chmod\s+777/,
  /killall|pkill/,
  /defaults\s+delete/,
  /launchctl\s+(unload|remove)/,
  /networksetup/,
  /pfctl/,
  /scutil/,
];

const HOME = process.env.HOME || '/Users/unknown';

/** Pending confirmations queue for dangerous actions */
const pendingConfirmations = new Map<string, PendingConfirmation>();

function generateId(): string {
  return `confirm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function isDangerousCommand(command: string): boolean {
  return DANGEROUS_PATTERNS.some((pattern) => pattern.test(command));
}

export function getPendingConfirmations(): PendingConfirmation[] {
  return Array.from(pendingConfirmations.values());
}

export function approveConfirmation(id: string): PendingConfirmation | null {
  const item = pendingConfirmations.get(id);
  if (item) pendingConfirmations.delete(id);
  return item ?? null;
}

export function denyConfirmation(id: string): boolean {
  return pendingConfirmations.delete(id);
}

/** Validate that a file path is within the user's home directory */
function validatePath(filePath: string): string {
  const resolved = resolve(filePath.replace(/^~/, HOME));
  const normalized = normalize(resolved);
  if (!normalized.startsWith(HOME)) {
    throw new Error(`Path outside home directory is not allowed: ${filePath}`);
  }
  return normalized;
}

// ─── Helpers ─────────────────────────────────────────────────────────

async function runOsascript(script: string): Promise<string> {
  const proc = Bun.spawn(['osascript', '-e', script], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const stdout = await new Response(proc.stdout).text();
  const stderr = await new Response(proc.stderr).text();
  const exitCode = await proc.exited;

  if (exitCode !== 0) {
    throw new Error(stderr.trim() || `osascript exited with code ${exitCode}`);
  }
  return stdout.trim();
}

async function runCommand(cmd: string[], options?: { cwd?: string; timeout?: number }): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const proc = Bun.spawn(cmd, {
    stdout: 'pipe',
    stderr: 'pipe',
    cwd: options?.cwd,
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutMs = options?.timeout ?? 30_000;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      proc.kill();
      reject(new Error(`Command timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    const [stdout, stderr, exitCode] = await Promise.race([
      Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]),
      timeoutPromise,
    ]) as [string, string, number];

    return { stdout: stdout.trim(), stderr: stderr.trim(), exitCode };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ─── App Control ─────────────────────────────────────────────────────

/** Launch an application by name */
export async function launchApp(appName: string): Promise<AutomationResult> {
  try {
    const { exitCode, stderr } = await runCommand(['open', '-a', appName]);
    if (exitCode !== 0) {
      return { success: false, error: stderr || `Failed to launch ${appName}` };
    }
    return { success: true, result: `Launched ${appName}` };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

/** Get the name of the currently focused application */
export async function getActiveApp(): Promise<AutomationResult> {
  try {
    const name = await runOsascript(
      'tell application "System Events" to get name of first process whose frontmost is true'
    );
    return { success: true, result: name };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

/** Get list of open windows with app names and titles */
export async function getWindowList(): Promise<AutomationResult> {
  try {
    const script = `
tell application "System Events"
  set output to ""
  repeat with proc in (every process whose background only is false)
    set procName to name of proc
    try
      repeat with win in (every window of proc)
        set output to output & procName & "|||" & name of win & "\\n"
      end repeat
    end try
  end repeat
  return output
end tell`;
    const raw = await runOsascript(script);
    const windows: WindowInfo[] = raw
      .split('\n')
      .filter((line) => line.includes('|||'))
      .map((line) => {
        const [app, title] = line.split('|||');
        return { app: app.trim(), title: title.trim() };
      });
    return { success: true, result: windows };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

/** Bring a window to the front */
export async function focusWindow(appName: string, windowTitle?: string): Promise<AutomationResult> {
  try {
    if (windowTitle) {
      await runOsascript(
        `tell application "${appName}" to activate
tell application "System Events" to tell process "${appName}"
  set frontmost to true
  try
    perform action "AXRaise" of (first window whose name contains "${windowTitle}")
  end try
end tell`
      );
    } else {
      await runOsascript(`tell application "${appName}" to activate`);
    }
    return { success: true, result: `Focused ${appName}${windowTitle ? ` — ${windowTitle}` : ''}` };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

// ─── Terminal Commands ───────────────────────────────────────────────

/** Execute a shell command and return output */
export async function runTerminalCommand(command: string, cwd?: string): Promise<AutomationResult> {
  if (isDangerousCommand(command)) {
    const id = generateId();
    const confirmation: PendingConfirmation = {
      id,
      action: 'runTerminalCommand',
      command,
      params: { cwd },
      timestamp: new Date().toISOString(),
    };
    pendingConfirmations.set(id, confirmation);
    return {
      success: false,
      error: `Dangerous command requires confirmation`,
      result: { confirmationRequired: true, confirmationId: id, command },
    };
  }

  try {
    const resolvedCwd = cwd ? validatePath(cwd) : undefined;
    const { stdout, stderr, exitCode } = await runCommand(
      ['bash', '-c', command],
      { cwd: resolvedCwd, timeout: 60_000 }
    );
    return {
      success: exitCode === 0,
      result: { stdout, stderr, exitCode },
      error: exitCode !== 0 ? (stderr || `Command exited with code ${exitCode}`) : undefined,
    };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

// ─── Keyboard / Mouse Input ─────────────────────────────────────────

/** Type text using AppleScript keystroke */
export async function typeText(text: string): Promise<AutomationResult> {
  try {
    // Escape double quotes and backslashes for AppleScript
    const escaped = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    await runOsascript(
      `tell application "System Events" to keystroke "${escaped}"`
    );
    return { success: true, result: `Typed: ${text}` };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

/** Press a keyboard shortcut */
export async function pressKey(key: string, modifiers?: string[]): Promise<AutomationResult> {
  try {
    const modMap: Record<string, string> = {
      cmd: 'command down',
      command: 'command down',
      shift: 'shift down',
      alt: 'option down',
      option: 'option down',
      ctrl: 'control down',
      control: 'control down',
    };

    const modString = modifiers?.length
      ? ` using {${modifiers.map((m) => modMap[m.toLowerCase()] || m).join(', ')}}`
      : '';

    // Handle special keys
    const specialKeys: Record<string, string> = {
      return: 'return',
      enter: 'return',
      tab: 'tab',
      escape: 'escape',
      esc: 'escape',
      space: 'space',
      delete: 'delete',
      backspace: 'delete',
      up: 'up arrow',
      down: 'down arrow',
      left: 'left arrow',
      right: 'right arrow',
    };

    const lowerKey = key.toLowerCase();
    if (specialKeys[lowerKey]) {
      await runOsascript(
        `tell application "System Events" to key code ${getKeyCode(specialKeys[lowerKey])}${modString}`
      );
    } else {
      await runOsascript(
        `tell application "System Events" to keystroke "${key}"${modString}`
      );
    }
    return { success: true, result: `Pressed: ${modifiers?.join('+') ?? ''}${modifiers?.length ? '+' : ''}${key}` };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

function getKeyCode(specialKey: string): number {
  const codes: Record<string, number> = {
    return: 36,
    tab: 48,
    escape: 53,
    space: 49,
    delete: 51,
    'up arrow': 126,
    'down arrow': 125,
    'left arrow': 123,
    'right arrow': 124,
  };
  return codes[specialKey] ?? 0;
}

/** Click at screen coordinates using AppleScript */
export async function clickAt(x: number, y: number): Promise<AutomationResult> {
  try {
    await runOsascript(
      `tell application "System Events" to click at {${Math.round(x)}, ${Math.round(y)}}`
    );
    return { success: true, result: `Clicked at (${x}, ${y})` };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

// ─── File Operations ─────────────────────────────────────────────────

/** Move or rename a file */
export async function moveFile(source: string, destination: string): Promise<AutomationResult> {
  try {
    const src = validatePath(source);
    const dst = validatePath(destination);

    if (!existsSync(src)) {
      return { success: false, error: `Source not found: ${source}` };
    }

    // If destination is a directory, move into it
    const finalDst = existsSync(dst) && statSync(dst).isDirectory()
      ? join(dst, src.split('/').pop()!)
      : dst;

    renameSync(src, finalDst);
    return { success: true, result: `Moved ${source} → ${finalDst}` };
  } catch (err: unknown) {
    // If cross-device, fallback to copy+delete
    if ((err as NodeJS.ErrnoException).code === 'EXDEV') {
      try {
        const src = validatePath(source);
        const dst = validatePath(destination);
        const finalDst = existsSync(dst) && statSync(dst).isDirectory()
          ? join(dst, src.split('/').pop()!)
          : dst;
        copyFileSync(src, finalDst);
        const { unlinkSync } = await import('fs');
        unlinkSync(src);
        return { success: true, result: `Moved ${source} → ${finalDst}` };
      } catch (copyErr: unknown) {
        return { success: false, error: (copyErr as Error).message };
      }
    }
    return { success: false, error: (err as Error).message };
  }
}

/** List directory contents */
export async function listFiles(directory: string): Promise<AutomationResult> {
  try {
    const dir = validatePath(directory);
    if (!existsSync(dir)) {
      return { success: false, error: `Directory not found: ${directory}` };
    }

    const entries = readdirSync(dir, { withFileTypes: true }).map((entry) => ({
      name: entry.name,
      type: entry.isDirectory() ? 'directory' : 'file',
      path: join(dir, entry.name),
    }));

    return { success: true, result: entries };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

/** Read file contents */
export async function readFile(path: string): Promise<AutomationResult> {
  try {
    const filePath = validatePath(path);
    if (!existsSync(filePath)) {
      return { success: false, error: `File not found: ${path}` };
    }

    const stat = statSync(filePath);
    if (stat.size > 1_000_000) {
      return { success: false, error: `File too large (${(stat.size / 1_000_000).toFixed(1)}MB). Max 1MB.` };
    }

    const content = readFileSync(filePath, 'utf-8');
    return { success: true, result: content };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

/** Write content to a file */
export async function writeFile(path: string, content: string): Promise<AutomationResult> {
  try {
    const filePath = validatePath(path);

    // Ensure parent directory exists
    const parentDir = filePath.substring(0, filePath.lastIndexOf('/'));
    if (!existsSync(parentDir)) {
      mkdirSync(parentDir, { recursive: true });
    }

    writeFileSync(filePath, content, 'utf-8');
    return { success: true, result: `Written to ${path}` };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

// ─── Screenshots ─────────────────────────────────────────────────────

/** Capture screen or region using macOS screencapture */
export async function takeScreenshot(region?: { x: number; y: number; w: number; h: number }): Promise<AutomationResult> {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const screenshotDir = join(HOME, 'Desktop', 'screenshots');
    if (!existsSync(screenshotDir)) {
      mkdirSync(screenshotDir, { recursive: true });
    }

    const filename = `jarvis-screenshot-${timestamp}.png`;
    const filepath = join(screenshotDir, filename);

    if (region) {
      // -R x,y,w,h captures a specific region
      const { x, y, w, h } = region;
      await runCommand([
        'screencapture', '-x', '-R',
        `${Math.round(x)},${Math.round(y)},${Math.round(w)},${Math.round(h)}`,
        filepath,
      ]);
    } else {
      // -x suppresses the shutter sound
      await runCommand(['screencapture', '-x', filepath]);
    }

    if (!existsSync(filepath)) {
      return { success: false, error: 'Screenshot was not saved — Screen Recording permission may be required' };
    }

    return { success: true, result: { path: filepath, filename } };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

// ─── Aggregate exports for the automation parser ─────────────────────

/** All available automation functions and their descriptions */
export const AUTOMATION_FUNCTIONS = {
  launchApp: { fn: launchApp, description: 'Open an application by name', params: ['appName: string'] },
  runTerminalCommand: { fn: runTerminalCommand, description: 'Execute a shell command', params: ['command: string', 'cwd?: string'] },
  typeText: { fn: typeText, description: 'Type text via keyboard', params: ['text: string'] },
  pressKey: { fn: pressKey, description: 'Press a keyboard shortcut', params: ['key: string', 'modifiers?: string[]'] },
  clickAt: { fn: clickAt, description: 'Click at screen coordinates', params: ['x: number', 'y: number'] },
  moveFile: { fn: moveFile, description: 'Move or rename a file', params: ['source: string', 'destination: string'] },
  listFiles: { fn: listFiles, description: 'List directory contents', params: ['directory: string'] },
  readFile: { fn: readFile, description: 'Read file contents', params: ['path: string'] },
  writeFile: { fn: writeFile, description: 'Write content to a file', params: ['path: string', 'content: string'] },
  getActiveApp: { fn: getActiveApp, description: 'Get the currently focused application', params: [] },
  getWindowList: { fn: getWindowList, description: 'List all open windows', params: [] },
  focusWindow: { fn: focusWindow, description: 'Bring a window to the front', params: ['appName: string', 'windowTitle?: string'] },
  takeScreenshot: { fn: takeScreenshot, description: 'Capture the screen or a region', params: ['region?: { x, y, w, h }'] },
} as const;

export type AutomationFunctionName = keyof typeof AUTOMATION_FUNCTIONS;

/** Execute an automation function by name */
export async function executeAction(
  action: AutomationFunctionName,
  params: Record<string, unknown>
): Promise<AutomationResult> {
  const entry = AUTOMATION_FUNCTIONS[action];
  if (!entry) {
    return { success: false, error: `Unknown automation action: ${action}` };
  }

  try {
    switch (action) {
      case 'launchApp':
        return await launchApp(params.appName as string);
      case 'runTerminalCommand':
        return await runTerminalCommand(params.command as string, params.cwd as string | undefined);
      case 'typeText':
        return await typeText(params.text as string);
      case 'pressKey':
        return await pressKey(params.key as string, params.modifiers as string[] | undefined);
      case 'clickAt':
        return await clickAt(params.x as number, params.y as number);
      case 'moveFile':
        return await moveFile(params.source as string, params.destination as string);
      case 'listFiles':
        return await listFiles(params.directory as string);
      case 'readFile':
        return await readFile(params.path as string);
      case 'writeFile':
        return await writeFile(params.path as string, params.content as string);
      case 'getActiveApp':
        return await getActiveApp();
      case 'getWindowList':
        return await getWindowList();
      case 'focusWindow':
        return await focusWindow(params.appName as string, params.windowTitle as string | undefined);
      case 'takeScreenshot':
        return await takeScreenshot(params.region as { x: number; y: number; w: number; h: number } | undefined);
      default:
        return { success: false, error: `Unhandled action: ${action}` };
    }
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}
