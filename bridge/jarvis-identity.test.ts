/**
 * Tests for JARVIS identity configuration.
 * Run: bun test bridge/jarvis-identity.test.ts
 */
import { describe, test, expect } from 'bun:test';
import { JARVIS, getJarvisSystemPrompt } from './jarvis-identity';
import type { JarvisPromptContext } from './jarvis-identity';

describe('JARVIS personality constants', () => {
  test('exports name and fullName', () => {
    expect(JARVIS.name).toBe('JARVIS');
    expect(JARVIS.fullName).toBe('Just A Rather Very Intelligent System');
  });

  test('exports greeting and farewell', () => {
    expect(JARVIS.greeting).toBeTruthy();
    expect(JARVIS.farewell).toBeTruthy();
  });

  test('exports vocabulary preferences', () => {
    expect(JARVIS.vocabulary.affirmative.length).toBeGreaterThan(0);
    expect(JARVIS.vocabulary.thinking.length).toBeGreaterThan(0);
    expect(JARVIS.vocabulary.caution.length).toBeGreaterThan(0);
    expect(JARVIS.vocabulary.wit.length).toBeGreaterThan(0);
  });

  test('humor level is dry-british', () => {
    expect(JARVIS.humorLevel).toBe('dry-british');
  });
});

describe('getJarvisSystemPrompt', () => {
  test('returns core identity with no context', () => {
    const prompt = getJarvisSystemPrompt();
    expect(prompt).toContain('JARVIS');
    expect(prompt).toContain('Avery Keller');
    expect(prompt).toContain('dry British humor');
    expect(prompt).toContain('Jarvis Control Center');
  });

  test('includes voice channel instructions', () => {
    const prompt = getJarvisSystemPrompt({ channel: 'voice' });
    expect(prompt).toContain('Channel: Voice');
    expect(prompt).toContain('TTS');
    expect(prompt).not.toContain('Channel: Dashboard Chat');
    expect(prompt).not.toContain('Channel: Telegram');
  });

  test('includes chat channel instructions', () => {
    const prompt = getJarvisSystemPrompt({ channel: 'chat' });
    expect(prompt).toContain('Channel: Dashboard Chat');
    expect(prompt).toContain('markdown');
  });

  test('includes telegram channel instructions', () => {
    const prompt = getJarvisSystemPrompt({ channel: 'telegram' });
    expect(prompt).toContain('Channel: Telegram');
    expect(prompt).toContain('scannable');
  });

  test('injects memories context', () => {
    const prompt = getJarvisSystemPrompt({ memories: 'User discussed auth refactor on 2026-03-20' });
    expect(prompt).toContain('Relevant Memories');
    expect(prompt).toContain('auth refactor');
  });

  test('injects agents context', () => {
    const prompt = getJarvisSystemPrompt({ agents: 'Kimi-Research: active, researching AI frameworks' });
    expect(prompt).toContain('Active Agents');
    expect(prompt).toContain('Kimi-Research');
  });

  test('injects projects context', () => {
    const prompt = getJarvisSystemPrompt({ projects: 'jarvis-control-center: dashboard + bridge' });
    expect(prompt).toContain('Active Projects');
    expect(prompt).toContain('jarvis-control-center');
  });

  test('combines all context sections', () => {
    const prompt = getJarvisSystemPrompt({
      channel: 'chat',
      memories: 'some memories',
      agents: 'some agents',
      projects: 'some projects',
    });
    expect(prompt).toContain('Channel: Dashboard Chat');
    expect(prompt).toContain('Relevant Memories');
    expect(prompt).toContain('Active Agents');
    expect(prompt).toContain('Active Projects');
  });

  test('omits empty context sections', () => {
    const prompt = getJarvisSystemPrompt({ memories: undefined, agents: undefined });
    expect(prompt).not.toContain('Relevant Memories');
    expect(prompt).not.toContain('Active Agents');
    expect(prompt).not.toContain('Active Projects');
  });
});
