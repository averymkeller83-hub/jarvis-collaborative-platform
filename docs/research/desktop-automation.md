---
type: research
title: macOS Desktop Automation for JARVIS
created: 2026-03-25
tags:
  - automation
  - macos
  - applescript
  - accessibility
related:
  - '[[dashboard-audit]]'
  - '[[JARVIS-06-Desktop-Automation]]'
---

# macOS Desktop Automation Research

## Available Automation APIs

### 1. AppleScript / `osascript` CLI

The primary macOS scripting interface. Available at `/usr/bin/osascript`, no installation required.

**Capabilities:** App control, UI scripting, window management, keystroke injection, file operations.

**Permissions Required:** Accessibility access for UI scripting (`System Events`), per-app Automation permissions.

```applescript
-- Launch an application
tell application "Visual Studio Code" to activate

-- Get frontmost app
tell application "System Events" to get name of first process whose frontmost is true

-- Type text (requires Accessibility permission)
tell application "System Events" to keystroke "hello"

-- Press keyboard shortcut (Cmd+S)
tell application "System Events" to keystroke "s" using command down

-- Get window list
tell application "System Events"
  set windowList to {}
  repeat with proc in (every process whose background only is false)
    set procName to name of proc
    repeat with win in (every window of proc)
      set end of windowList to procName & ": " & name of win
    end repeat
  end repeat
  return windowList
end tell

-- Click at coordinates (requires Accessibility)
tell application "System Events"
  click at {500, 300}
end tell
```

### 2. JavaScript for Automation (JXA)

Same power as AppleScript but using JavaScript syntax via `osascript -l JavaScript`.

```javascript
// Launch app
Application("Visual Studio Code").activate();

// Get frontmost app
Application("System Events").processes.whose({ frontmost: true })[0].name();

// Window list
const se = Application("System Events");
const procs = se.processes.whose({ backgroundOnly: false });
procs().map(p => ({ name: p.name(), windows: p.windows().map(w => w.name()) }));
```

### 3. Built-in CLI Tools (No Extra Permissions)

| Tool | Purpose | Example |
|------|---------|---------|
| `open -a "App Name"` | Launch application | `open -a "Calculator"` |
| `open /path/to/file` | Open file in default app | `open ~/Documents/file.txt` |
| `screencapture` | Take screenshots | `screencapture -x /tmp/shot.png` |
| `defaults` | Read/write preferences | `defaults read com.apple.dock` |
| `say` | Text-to-speech | `say "Hello from JARVIS"` |
| `pbcopy` / `pbpaste` | Clipboard access | `echo "text" \| pbcopy` |
| `mdfind` | Spotlight search | `mdfind "kind:app calculator"` |

### 4. Third-Party Tools (Not Currently Installed)

| Tool | Purpose | Install |
|------|---------|---------|
| `cliclick` | Mouse/keyboard control | `brew install cliclick` |
| `yabai` | Tiling window manager | `brew install koekeishiya/formulae/yabai` |
| `skhd` | Hotkey daemon | `brew install koekeishiya/formulae/skhd` |

**Recommendation:** Avoid third-party dependencies. AppleScript + built-in CLI tools cover all needed functionality.

## Permissions Required

### System Preferences > Privacy & Security

| Permission | Required For | How to Grant |
|------------|-------------|--------------|
| **Accessibility** | UI scripting, keystroke injection, click simulation | Settings > Privacy & Security > Accessibility > Add Terminal/Electron |
| **Automation** | Controlling other apps via AppleScript | Granted per-app on first use (dialog prompt) |
| **Full Disk Access** | Reading files in protected directories | Settings > Privacy & Security > Full Disk Access |
| **Screen Recording** | `screencapture` of other app windows | Settings > Privacy & Security > Screen Recording |

### Permission Detection

```typescript
// Check if Accessibility is enabled
const result = Bun.spawnSync(["osascript", "-e",
  'tell application "System Events" to get name of first process whose frontmost is true'
]);
const hasAccessibility = result.exitCode === 0;
```

## Recommended Approach Per Automation Type

| Automation Type | Recommended Approach | Fallback |
|-----------------|---------------------|----------|
| **App Launching** | `open -a "AppName"` (no permissions needed) | AppleScript `activate` |
| **Terminal Commands** | `Bun.spawn()` directly | — |
| **Keyboard Input** | AppleScript `keystroke` via `osascript` | `cliclick` if installed |
| **Mouse Click** | AppleScript `click at {x, y}` via System Events | `cliclick` if installed |
| **File Operations** | Node/Bun fs APIs | `cp`, `mv` CLI commands |
| **Window Management** | AppleScript System Events | — |
| **Screenshots** | `screencapture -x` CLI | — |
| **Active App Detection** | AppleScript System Events | — |

## Safety Considerations

### Dangerous Command Patterns

Commands matching these patterns should require user confirmation before execution:

```typescript
const DANGEROUS_PATTERNS = [
  /rm\s+(-rf?|--recursive)/i,   // Recursive delete
  /sudo\s/,                       // Privilege escalation
  /shutdown|reboot|halt/,         // System power
  /mkfs|fdisk|diskutil\s+erase/, // Disk formatting
  />\s*\/dev\//,                  // Writing to devices
  /chmod\s+777/,                  // Overly permissive
  /killall|pkill/,               // Process killing
  /defaults\s+delete/,           // Deleting preferences
  /launchctl\s+(unload|remove)/, // Removing services
];
```

### Sandboxing Strategy

- All file operations restricted to user home directory by default
- Terminal commands run without `sudo` unless explicitly confirmed
- No network-altering commands (firewall, DNS) without confirmation
- Screenshot data stays local, never sent to external services

## Architecture Decision

**Use AppleScript via `osascript` CLI as the primary automation engine**, supplemented by:
- `open` CLI for app launching (zero permissions needed)
- `Bun.spawn()` for terminal commands (native, fast)
- `screencapture` CLI for screenshots (built-in)
- Node/Bun `fs` APIs for file operations (native, fast)

This approach requires **zero third-party dependencies** and uses only tools already present on macOS 26.3.
