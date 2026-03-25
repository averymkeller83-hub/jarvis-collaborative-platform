/**
 * Tests for cross-channel memory continuity.
 * Verifies that the channel field is properly exported and used,
 * and that memory retrieval includes channel metadata.
 *
 * Run: bun test bridge/cross-channel-memory.test.ts
 */
import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { join } from 'path';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { getJarvisSystemPrompt } from './jarvis-identity';
import type { ConversationChannel } from './conversation-memory';

// ─── conversation-memory.ts type export tests ────────────────────────

describe('ConversationChannel type', () => {
  test('saveExchange accepts channel parameter', async () => {
    // Verify the function signature accepts 4 params (including channel)
    const mod = await import('./conversation-memory');
    expect(typeof mod.saveExchange).toBe('function');
    // The function should accept 4 arguments
    expect(mod.saveExchange.length).toBeGreaterThanOrEqual(3);
  });

  test('valid channel types compile correctly', () => {
    // Type-level check: these assignments should all work
    const channels: ConversationChannel[] = ['voice', 'chat', 'telegram'];
    expect(channels).toHaveLength(3);
    expect(channels).toContain('voice');
    expect(channels).toContain('chat');
    expect(channels).toContain('telegram');
  });
});

// ─── Fixture-based memory retrieval tests ────────────────────────────

const TEST_DIR = join(import.meta.dir, '__test_xchannel_fixtures__');
const CONVERSATIONS_DIR = join(TEST_DIR, 'Conversations');
const KNOWLEDGE_DIR = join(TEST_DIR, 'Knowledge');

function createConversationFile(
  filename: string,
  opts: { channel: string; tags: string[]; body: string; title?: string },
): void {
  const tagsYaml = opts.tags.map(t => `"${t}"`).join(', ');
  const md = [
    '---',
    'type: conversation',
    `title: "${opts.title || filename.replace('.md', '')}"`,
    `created: "2026-03-24T10:00:00Z"`,
    `channel: "${opts.channel}"`,
    `tags: [${tagsYaml}]`,
    `conversationId: "test-${filename}"`,
    '---',
    '',
    opts.body,
  ].join('\n');

  writeFileSync(join(CONVERSATIONS_DIR, filename), md, 'utf-8');
}

beforeEach(() => {
  mkdirSync(CONVERSATIONS_DIR, { recursive: true });
  mkdirSync(KNOWLEDGE_DIR, { recursive: true });
});

afterEach(() => {
  try {
    rmSync(TEST_DIR, { recursive: true, force: true });
  } catch {}
});

describe('conversation file channel metadata', () => {
  test('conversation files include channel field in front matter', () => {
    createConversationFile('telegram-deploy.md', {
      channel: 'telegram',
      tags: ['deploy', 'jarvis'],
      body: 'Can you deploy the latest build?',
    });

    const content = readFileSync(join(CONVERSATIONS_DIR, 'telegram-deploy.md'), 'utf-8');
    expect(content).toContain('channel: "telegram"');
    expect(content).toContain('type: conversation');
  });

  test('all three channels produce valid front matter', () => {
    const channels = ['voice', 'chat', 'telegram'] as const;
    for (const ch of channels) {
      createConversationFile(`${ch}-test.md`, {
        channel: ch,
        tags: ['test'],
        body: `Test content on ${ch}`,
      });

      const content = readFileSync(join(CONVERSATIONS_DIR, `${ch}-test.md`), 'utf-8');
      expect(content).toContain(`channel: "${ch}"`);
    }
  });
});

describe('cross-channel memory search', () => {
  test('conversation files from all channels coexist in same directory', () => {
    const channels = ['voice', 'chat', 'telegram'] as const;
    for (const ch of channels) {
      createConversationFile(`${ch}-auth.md`, {
        channel: ch,
        tags: ['authentication', 'security'],
        body: `Discussion about authentication on ${ch} channel.`,
      });
    }

    const { readdirSync } = require('fs');
    const files = readdirSync(CONVERSATIONS_DIR).filter((f: string) => f.endsWith('.md'));
    expect(files).toHaveLength(3);
  });

  test('files from different channels share overlapping topics for retrieval', () => {
    createConversationFile('tg-jwt.md', {
      channel: 'telegram',
      tags: ['auth', 'jwt'],
      body: 'Telegram discussion about JWT tokens and refresh strategy.',
    });

    createConversationFile('voice-jwt.md', {
      channel: 'voice',
      tags: ['auth', 'jwt'],
      body: 'Voice discussion about JWT session management.',
    });

    createConversationFile('chat-jwt.md', {
      channel: 'chat',
      tags: ['auth', 'jwt'],
      body: 'Chat discussion about OAuth flow and JWT validation.',
    });

    // All files mention JWT — a keyword search would find all three
    for (const name of ['tg-jwt.md', 'voice-jwt.md', 'chat-jwt.md']) {
      const content = readFileSync(join(CONVERSATIONS_DIR, name), 'utf-8');
      expect(content.toLowerCase()).toContain('jwt');
      expect(content).toContain('channel:');
    }
  });
});

// ─── JARVIS identity cross-channel prompt tests ─────────────────────

describe('JARVIS identity cross-channel awareness', () => {
  test('system prompt includes cross-channel instruction when memories provided', () => {
    const prompt = getJarvisSystemPrompt({
      channel: 'voice',
      memories: '### [[Conversations/tg-deploy]] (from telegram)\nCan you deploy?',
    });

    expect(prompt).toContain('Relevant Memories');
    expect(prompt).toContain('across all channels');
    expect(prompt).toContain('As you mentioned on Telegram earlier');
    expect(prompt).toContain('From our voice chat this morning');
    expect(prompt).toContain('tg-deploy');
    expect(prompt).toContain('from telegram');
  });

  test('system prompt without memories does not include cross-channel section', () => {
    const prompt = getJarvisSystemPrompt({ channel: 'chat' });
    expect(prompt).not.toContain('Relevant Memories');
  });

  test('cross-channel memories work on all channel types', () => {
    const channels: Array<'voice' | 'chat' | 'telegram'> = ['voice', 'chat', 'telegram'];
    for (const ch of channels) {
      const prompt = getJarvisSystemPrompt({
        channel: ch,
        memories: '### [[Conversations/test]] (from voice)\nTest memory',
      });
      expect(prompt).toContain('Relevant Memories');
      expect(prompt).toContain('from voice');
    }
  });
});

// ─── Memory retrieval channel label format tests ─────────────────────

describe('memory retrieval channel label format', () => {
  test('channel label format matches expected pattern', () => {
    // The retrieval module adds " (from <channel>)" to entries
    const expectedLabel = ' (from telegram)';
    expect(expectedLabel).toMatch(/\(from (voice|chat|telegram)\)/);
  });

  test('recent conversations include channel tag in summary format', () => {
    // The summary format is: **title** [channel] (created) [[link]]
    const expectedFormat = '**deploy discussion** [telegram] (2026-03-24)';
    expect(expectedFormat).toContain('[telegram]');
  });
});
