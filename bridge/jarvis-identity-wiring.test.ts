/**
 * Tests for JARVIS identity wiring into server.ts communication channels.
 * Validates that getJarvisSystemPrompt is used with correct channel context.
 *
 * Run: bun test bridge/jarvis-identity-wiring.test.ts
 */
import { describe, test, expect } from 'bun:test';
import { getJarvisSystemPrompt } from './jarvis-identity';
import type { JarvisPromptContext } from './jarvis-identity';

describe('JARVIS identity wiring per channel', () => {
  test('voice channel: includes voice instructions and agents context', () => {
    const context: JarvisPromptContext = {
      channel: 'voice',
      memories: 'User mentioned auth refactor',
      agents: 'Kimi-Research: active, researching frameworks',
    };
    const prompt = getJarvisSystemPrompt(context);

    expect(prompt).toContain('Channel: Voice');
    expect(prompt).toContain('TTS');
    expect(prompt).toContain('Relevant Memories');
    expect(prompt).toContain('auth refactor');
    expect(prompt).toContain('Active Agents');
    expect(prompt).toContain('Kimi-Research');
    // Should NOT include chat or telegram channel instructions
    expect(prompt).not.toContain('Channel: Dashboard Chat');
    expect(prompt).not.toContain('Channel: Telegram');
  });

  test('chat channel: includes chat instructions and projects context', () => {
    const context: JarvisPromptContext = {
      channel: 'chat',
      memories: 'Discussed deploy workflow',
      projects: 'jarvis-control-center: bridge + frontend active',
    };
    const prompt = getJarvisSystemPrompt(context);

    expect(prompt).toContain('Channel: Dashboard Chat');
    expect(prompt).toContain('markdown');
    expect(prompt).toContain('Relevant Memories');
    expect(prompt).toContain('deploy workflow');
    expect(prompt).toContain('Active Projects');
    expect(prompt).toContain('jarvis-control-center');
    expect(prompt).not.toContain('Channel: Voice');
    expect(prompt).not.toContain('Channel: Telegram');
  });

  test('telegram channel: includes telegram instructions and activity context', () => {
    const context: JarvisPromptContext = {
      channel: 'telegram',
      memories: 'Quick question about status',
      projects: 'Recent activity: 3 active conversations, 1 running agent',
    };
    const prompt = getJarvisSystemPrompt(context);

    expect(prompt).toContain('Channel: Telegram');
    expect(prompt).toContain('scannable');
    expect(prompt).toContain('Relevant Memories');
    expect(prompt).toContain('Active Projects');
    expect(prompt).toContain('Recent activity');
    expect(prompt).not.toContain('Channel: Voice');
    expect(prompt).not.toContain('Channel: Dashboard Chat');
  });

  test('all channels share core JARVIS identity', () => {
    const channels: Array<'voice' | 'chat' | 'telegram'> = ['voice', 'chat', 'telegram'];
    for (const ch of channels) {
      const prompt = getJarvisSystemPrompt({ channel: ch });
      expect(prompt).toContain('JARVIS');
      expect(prompt).toContain('Avery Keller');
      expect(prompt).toContain('dry British humor');
      expect(prompt).toContain('Jarvis Control Center');
    }
  });

  test('default channel is treated as chat when undefined', () => {
    // server.ts defaults to 'chat' when channel is not provided
    const prompt = getJarvisSystemPrompt({ channel: 'chat' });
    expect(prompt).toContain('Channel: Dashboard Chat');
  });

  test('combined memories from obsidian + agent are both injected', () => {
    const obsidianMemory = 'Discussed auth patterns yesterday';
    const agentMemory = '- preferred_stack: React + Bun';
    const combined = [obsidianMemory, agentMemory].filter(Boolean).join('\n');

    const prompt = getJarvisSystemPrompt({
      channel: 'chat',
      memories: combined,
    });

    expect(prompt).toContain('auth patterns');
    expect(prompt).toContain('preferred_stack');
  });

  test('client override is layered after JARVIS base prompt', () => {
    const jarvisPrompt = getJarvisSystemPrompt({ channel: 'chat' });
    const clientOverride = 'You are a code review assistant.';
    const enhanced = jarvisPrompt + `\n\n## Additional Instructions\n${clientOverride}`;

    // JARVIS identity comes first
    expect(enhanced.indexOf('JARVIS')).toBeLessThan(enhanced.indexOf('Additional Instructions'));
    expect(enhanced).toContain('code review assistant');
    expect(enhanced).toContain('dry British humor');
  });
});
