---
type: reference
title: macOS Permissions Setup for JARVIS Desktop Automation
created: 2026-03-25
tags:
  - automation
  - macos
  - permissions
  - accessibility
related:
  - '[[desktop-automation]]'
---

# macOS Permissions for JARVIS Desktop Automation

## Required Permissions

JARVIS desktop automation uses three macOS permission categories. All must be granted
to the host process (Terminal, iTerm, VS Code, or whichever app runs the bridge server).

### 1. Accessibility (Required)

**What it enables:** `System Events` AppleScript — keyboard/mouse simulation, window
management, active app detection, window listing.

**Functions that need it:**
- `getActiveApp()` — reads frontmost process name
- `getWindowList()` — enumerates all windows via System Events
- `focusWindow()` — activates and raises windows
- `typeText()` — simulates keystrokes
- `pressKey()` — simulates keyboard shortcuts
- `clickAt()` — simulates mouse clicks

**How to grant:**
System Settings → Privacy & Security → Accessibility → Add terminal app (+ toggle on)

### 2. Screen Recording (Required for screenshots)

**What it enables:** `screencapture` CLI — full-screen and region captures.

**Functions that need it:**
- `takeScreenshot()` — captures screen or region to PNG

**How to grant:**
System Settings → Privacy & Security → Screen & System Audio Recording → Add terminal app

### 3. Automation / Apple Events (Auto-prompted)

**What it enables:** Sending AppleScript commands to specific apps (e.g., telling Calculator to quit).

**Functions that need it:**
- `launchApp()` — uses `open -a` (no extra permission) but quit/activate uses AppleScript
- `focusWindow()` — tells target app to activate

**How to grant:**
macOS auto-prompts on first use. Approve when asked. Can also be managed in:
System Settings → Privacy & Security → Automation

### 4. Full Disk Access (Optional)

**Not required** for normal operation. File operations are sandboxed to `$HOME` by the
`validatePath()` safety layer. Only needed if JARVIS must read/write outside home.

## Permission Status (Verified 2026-03-25)

| Permission | Status | Verification Method |
|---|---|---|
| Accessibility | Granted | `getActiveApp()` returned "Electron" |
| Screen Recording | Granted | `takeScreenshot()` saved PNG to disk |
| Automation (System Events) | Granted | Window list enumeration succeeded |
| `osascript` CLI | Available | `/usr/bin/osascript` |
| `screencapture` CLI | Available | `/usr/sbin/screencapture` |
| `cliclick` (optional) | Not installed | Not needed — using AppleScript instead |

## Test Results (2026-03-25)

All 108 tests passing across 4 test files:

| Test File | Tests | Status |
|---|---|---|
| `desktop-automation.test.ts` | 22 | Pass |
| `automation-parser.test.ts` | 35 | Pass |
| `desktop-automation-integration.test.ts` | 27 | Pass |
| `desktop-automation-live.test.ts` | 24 | Pass |

### Live Test Coverage

| Function | Test | Result |
|---|---|---|
| `launchApp("Calculator")` | Opens Calculator, then quits it | Pass |
| `launchApp("NonExistent")` | Returns error | Pass |
| `runTerminalCommand("echo hello")` | Returns stdout "hello" | Pass |
| `runTerminalCommand("pwd", HOME)` | Returns home directory | Pass |
| `getActiveApp()` | Returns non-empty string | Pass |
| `getWindowList()` | Returns array with app/title objects | Pass |
| `takeScreenshot()` | Saves PNG to ~/Desktop/screenshots/ | Pass |
| `takeScreenshot({x,y,w,h})` | Saves region PNG | Pass |
| `writeFile` + `readFile` | Round-trip content match | Pass |
| `listFiles` | Returns file/directory entries | Pass |
| `moveFile` | Source gone, destination exists | Pass |
| Safety: `rm -rf` | Blocked, queued for confirmation | Pass |
| Safety: `sudo` | Blocked, queued for confirmation | Pass |
| Safety: `shutdown` | Blocked, queued for confirmation | Pass |
| Safety: `killall` | Blocked, queued for confirmation | Pass |
| Safety: approve flow | Returns item, clears queue | Pass |
| Pipeline: intent mode | Detects + executes echo | Pass |
| Pipeline: toolcall mode | Parses + executes JSON block | Pass |

## Troubleshooting

**"Not allowed to send keystrokes"**
→ Grant Accessibility permission to the terminal app in System Settings.

**Screenshot saved but is blank/black**
→ Grant Screen Recording permission to the terminal app.

**"Not allowed to send Apple events to System Events"**
→ Approve the automation dialog when macOS prompts, or grant in Automation settings.
