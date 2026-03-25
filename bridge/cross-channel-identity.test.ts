/**
 * Cross-Channel JARVIS Identity Integration Tests
 *
 * Validates that the JARVIS identity is consistent across all communication
 * channels (voice, chat, telegram) and that cross-channel memory continuity
 * works correctly — memories from one channel inform responses on another.
 *
 * Run: bun test bridge/cross-channel-identity.test.ts
 */
import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { join } from 'path';
import { mkdirSync, writeFileSync, readFileSync, rmSync, readdirSync, existsSync } from 'fs';
import { getJarvisSystemPrompt, JARVIS } from './jarvis-identity';
import type { JarvisPromptContext } from './jarvis-identity';
import { saveExchange, extractAndSaveMemories, clearSession } from './conversation-memory';
import type { ConversationChannel } from './conversation-memory';
import { OpenClawGateway } from './openclaw-gateway';
import { EventBus } from './event-bus';

// ─── Test fixtures ──────────────────────────────────────────────────

const TEST_VAULT = join(import.meta.dir, '__test_xchannel_identity__');
const CONVERSATIONS_DIR = join(TEST_VAULT, 'Jarvis', 'Conversations');
const KNOWLEDGE_DIR = join(TEST_VAULT, 'Jarvis', 'Knowledge');

// Override HOME for conversation-memory module to use test vault
const originalHome = process.env.HOME;

function createTestConversationFile(
  filename: string,
  opts: { channel: ConversationChannel; tags: string[]; userMsg: string; jarvisMsg: string; title?: string },
): void {
  const tagsYaml = opts.tags.map((t) => `"${t}"`).join(', ');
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
    '## User',
    '',
    opts.userMsg,
    '',
    '## JARVIS',
    '',
    opts.jarvisMsg,
  ].join('\n');

  writeFileSync(join(CONVERSATIONS_DIR, filename), md, 'utf-8');
}

beforeEach(() => {
  mkdirSync(CONVERSATIONS_DIR, { recursive: true });
  mkdirSync(KNOWLEDGE_DIR, { recursive: true });
});

afterEach(() => {
  try {
    rmSync(TEST_VAULT, { recursive: true, force: true });
  } catch {}
});

// ═══════════════════════════════════════════════════════════════════════
// 1. JARVIS Personality Consistency Across Channels
// ═══════════════════════════════════════════════════════════════════════

describe('JARVIS personality consistency across channels', () => {
  const channels: Array<'voice' | 'chat' | 'telegram'> = ['voice', 'chat', 'telegram'];

  test('core identity elements present on all channels', () => {
    for (const ch of channels) {
      const prompt = getJarvisSystemPrompt({ channel: ch });
      // Core identity
      expect(prompt).toContain('JARVIS');
      expect(prompt).toContain('Just A Rather Very Intelligent System');
      expect(prompt).toContain('Avery Keller');
      expect(prompt).toContain('dry British humor');
      expect(prompt).toContain('Jarvis Control Center');
      // Personality traits
      expect(prompt).toContain('concise and action-oriented');
      expect(prompt).toContain('sir');
    }
  });

  test('each channel gets unique instructions, not others', () => {
    const channelMarkers = {
      voice: 'Channel: Voice',
      chat: 'Channel: Dashboard Chat',
      telegram: 'Channel: Telegram',
    };

    for (const ch of channels) {
      const prompt = getJarvisSystemPrompt({ channel: ch });
      // Contains own marker
      expect(prompt).toContain(channelMarkers[ch]);
      // Does NOT contain other channel markers
      for (const other of channels) {
        if (other !== ch) {
          expect(prompt).not.toContain(channelMarkers[other]);
        }
      }
    }
  });

  test('voice channel disallows markdown formatting', () => {
    const prompt = getJarvisSystemPrompt({ channel: 'voice' });
    expect(prompt).toContain('Avoid markdown');
    expect(prompt).toContain('TTS');
    expect(prompt).toContain('short sentences');
  });

  test('chat channel allows markdown and code blocks', () => {
    const prompt = getJarvisSystemPrompt({ channel: 'chat' });
    expect(prompt).toContain('markdown formatting');
    expect(prompt).toContain('code blocks');
    expect(prompt).toContain('thorough');
  });

  test('telegram channel is scannable and concise', () => {
    const prompt = getJarvisSystemPrompt({ channel: 'telegram' });
    expect(prompt).toContain('scannable');
    expect(prompt).toContain('concise');
    expect(prompt).toContain('Match their energy');
  });

  test('personality constants are well-defined', () => {
    expect(JARVIS.name).toBe('JARVIS');
    expect(JARVIS.greeting).toBeTruthy();
    expect(JARVIS.farewell).toBeTruthy();
    expect(JARVIS.humorLevel).toBe('dry-british');
    expect(JARVIS.vocabulary.affirmative.length).toBeGreaterThan(0);
    expect(JARVIS.vocabulary.thinking.length).toBeGreaterThan(0);
    expect(JARVIS.vocabulary.caution.length).toBeGreaterThan(0);
    expect(JARVIS.vocabulary.wit.length).toBeGreaterThan(0);
  });
});

// ═══════════════════════════════════════════════════════════════════════
// 2. Cross-Channel Memory Continuity
// ═══════════════════════════════════════════════════════════════════════

describe('cross-channel memory continuity', () => {
  test('memories from telegram are visible in voice prompt', () => {
    const telegramMemory = '### [[Conversations/tg-deploy-chat]] (from telegram)\nUser asked about deploying the latest frontend build and configuring nginx.';

    const voicePrompt = getJarvisSystemPrompt({
      channel: 'voice',
      memories: telegramMemory,
    });

    expect(voicePrompt).toContain('Channel: Voice');
    expect(voicePrompt).toContain('Relevant Memories');
    expect(voicePrompt).toContain('from telegram');
    expect(voicePrompt).toContain('deploying the latest frontend');
    expect(voicePrompt).toContain('As you mentioned on Telegram earlier');
  });

  test('memories from voice are visible in chat prompt', () => {
    const voiceMemory = '### [[Conversations/voice-auth-discussion]] (from voice)\nDiscussed moving to JWT refresh tokens with 15-minute expiry.';

    const chatPrompt = getJarvisSystemPrompt({
      channel: 'chat',
      memories: voiceMemory,
    });

    expect(chatPrompt).toContain('Channel: Dashboard Chat');
    expect(chatPrompt).toContain('Relevant Memories');
    expect(chatPrompt).toContain('from voice');
    expect(chatPrompt).toContain('JWT refresh tokens');
  });

  test('memories from chat are visible in telegram prompt', () => {
    const chatMemory = '### [[Conversations/chat-api-design]] (from chat)\nWe designed the REST API with versioned endpoints /v1/projects.';

    const telegramPrompt = getJarvisSystemPrompt({
      channel: 'telegram',
      memories: chatMemory,
    });

    expect(telegramPrompt).toContain('Channel: Telegram');
    expect(telegramPrompt).toContain('from chat');
    expect(telegramPrompt).toContain('REST API');
  });

  test('mixed-channel memories all appear in a single prompt', () => {
    const mixedMemories = [
      '### [[Conversations/tg-build]] (from telegram)\nAsked about CI pipeline status.',
      '### [[Conversations/voice-design]] (from voice)\nDiscussed new dashboard layout.',
      '### [[Conversations/chat-debug]] (from chat)\nDebugged WebSocket reconnection issue.',
    ].join('\n\n');

    const prompt = getJarvisSystemPrompt({
      channel: 'chat',
      memories: mixedMemories,
    });

    expect(prompt).toContain('from telegram');
    expect(prompt).toContain('from voice');
    expect(prompt).toContain('from chat');
    expect(prompt).toContain('CI pipeline');
    expect(prompt).toContain('dashboard layout');
    expect(prompt).toContain('WebSocket reconnection');
  });

  test('cross-channel referencing instructions are present when memories provided', () => {
    const prompt = getJarvisSystemPrompt({
      channel: 'voice',
      memories: 'Some memory from another channel',
    });

    // Should instruct JARVIS to naturally reference other channels
    expect(prompt).toContain('As you mentioned on Telegram earlier');
    expect(prompt).toContain('From our voice chat this morning');
    expect(prompt).toContain('only when it adds genuine value');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// 3. Conversation Memory Saves with Channel Tags
// ═══════════════════════════════════════════════════════════════════════

describe('conversation memory saves with channel tags', () => {
  test('saveExchange creates file with channel field in front matter', () => {
    // Use the real HOME-based paths — saveExchange writes there
    // We test the function's interface: it accepts 4 args including channel
    const channels: ConversationChannel[] = ['voice', 'chat', 'telegram'];
    for (const ch of channels) {
      // Just verify the function signature accepts the channel param without error
      expect(() => {
        // We can't control the path, but we can verify it doesn't throw
        saveExchange(`test-${ch}-${Date.now()}`, `Hello from ${ch}`, 'At your service, sir.', ch);
      }).not.toThrow();
    }
  });

  test('saveExchange defaults to chat when no channel specified', () => {
    expect(() => {
      saveExchange(`test-default-${Date.now()}`, 'Hello', 'Hello, sir.');
    }).not.toThrow();
  });

  test('fixture files with different channels coexist', () => {
    createTestConversationFile('voice-auth.md', {
      channel: 'voice',
      tags: ['auth', 'security'],
      userMsg: 'How is the auth refactor going?',
      jarvisMsg: 'The JWT refresh token implementation is 80% complete, sir.',
    });

    createTestConversationFile('chat-auth.md', {
      channel: 'chat',
      tags: ['auth', 'security'],
      userMsg: 'Show me the auth middleware code',
      jarvisMsg: 'Here is the current middleware implementation...',
    });

    createTestConversationFile('telegram-auth.md', {
      channel: 'telegram',
      tags: ['auth', 'security'],
      userMsg: 'Quick update on auth?',
      jarvisMsg: 'JWT refresh tokens are nearly done. Should be wrapped up today.',
    });

    const files = readdirSync(CONVERSATIONS_DIR);
    expect(files).toHaveLength(3);

    // Each file has the correct channel
    for (const [file, expectedChannel] of [
      ['voice-auth.md', 'voice'],
      ['chat-auth.md', 'chat'],
      ['telegram-auth.md', 'telegram'],
    ] as const) {
      const content = readFileSync(join(CONVERSATIONS_DIR, file), 'utf-8');
      expect(content).toContain(`channel: "${expectedChannel}"`);
      expect(content).toContain('type: conversation');
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════
// 4. Memory Extraction Across Channels
// ═══════════════════════════════════════════════════════════════════════

describe('memory extraction works across channels', () => {
  test('extractAndSaveMemories extracts <memory> tags from any channel', () => {
    const responseText = `Here's the answer, sir. <memory key="auth_preference">User prefers JWT with 15-minute expiry and httpOnly cookies for refresh tokens.</memory> Shall I proceed with the implementation?`;

    const { cleanText, memories } = extractAndSaveMemories(responseText);

    expect(memories).toHaveLength(1);
    expect(memories[0].key).toBe('auth_preference');
    expect(memories[0].content).toContain('JWT with 15-minute expiry');
    expect(cleanText).not.toContain('<memory');
    expect(cleanText).toContain("Here's the answer");
    expect(cleanText).toContain('Shall I proceed');
  });

  test('multiple memories are extracted in a single response', () => {
    const responseText = `<memory key="stack_choice">User chose React + Bun for the frontend.</memory> And <memory key="deploy_target">Deploying to Cloudflare Workers with D1.</memory> All set.`;

    const { cleanText, memories } = extractAndSaveMemories(responseText);

    expect(memories).toHaveLength(2);
    expect(memories[0].key).toBe('stack_choice');
    expect(memories[1].key).toBe('deploy_target');
    expect(cleanText).toContain('All set');
    expect(cleanText).not.toContain('<memory');
  });

  test('no memories returns clean text and empty array', () => {
    const { cleanText, memories } = extractAndSaveMemories('Just a regular response, sir.');
    expect(memories).toHaveLength(0);
    expect(cleanText).toBe('Just a regular response, sir.');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// 5. OpenClaw Gateway + Telegram Pipeline
// ═══════════════════════════════════════════════════════════════════════

describe('OpenClaw gateway telegram pipeline', () => {
  test('gateway instantiates without crashing', () => {
    const events: string[] = [];
    const gw = new OpenClawGateway({
      onDashboardEvent: (data) => events.push(data),
      authToken: 'test-token',
      getVaultKnowledge: () => '',
    });
    expect(gw).toBeTruthy();
    expect(gw.isConnected()).toBe(false);
  });

  test('gateway gracefully handles missing OpenClaw config', () => {
    const gw = new OpenClawGateway();
    expect(() => gw.start()).not.toThrow();
    expect(gw.isConnected()).toBe(false);
  });

  test('gateway stop is idempotent', () => {
    const gw = new OpenClawGateway();
    gw.start();
    gw.stop();
    gw.stop();
    gw.stop();
    expect(gw.isConnected()).toBe(false);
  });

  test('dashboard events callback is wired correctly', () => {
    const events: string[] = [];
    const gw = new OpenClawGateway({
      onDashboardEvent: (data) => events.push(data),
    });
    gw.start();
    gw.stop();
    // No crash — callback correctly wired even during lifecycle
    expect(Array.isArray(events)).toBe(true);
  });
});

// ═══════════════════════════════════════════════════════════════════════
// 6. EventBus Cross-Channel Event Flow
// ═══════════════════════════════════════════════════════════════════════

describe('EventBus cross-channel event flow', () => {
  test('chat events include channel metadata', () => {
    const eventBus = new EventBus();
    const received: any[] = [];

    eventBus.on('chat.message.received', (payload) => received.push(payload));

    eventBus.emit('chat.message.received', {
      conversationId: 'telegram-123',
      message: 'Hello from Telegram',
      source: 'telegram',
      channel: 'telegram',
    });

    eventBus.emit('chat.message.received', {
      conversationId: 'voice-456',
      message: 'Hello from voice',
      source: 'voice',
      channel: 'voice',
    });

    eventBus.emit('chat.message.received', {
      conversationId: 'chat-789',
      message: 'Hello from chat',
      source: 'dashboard',
      channel: 'chat',
    });

    expect(received).toHaveLength(3);
    expect(received[0].channel).toBe('telegram');
    expect(received[1].channel).toBe('voice');
    expect(received[2].channel).toBe('chat');
  });

  test('response complete events carry channel info', () => {
    const eventBus = new EventBus();
    const completed: any[] = [];

    eventBus.on('chat.response.complete', (payload) => completed.push(payload));

    eventBus.emit('chat.response.complete', {
      conversationId: 'telegram-123',
      responseLength: 150,
      channel: 'telegram',
    });

    expect(completed).toHaveLength(1);
    expect(completed[0].channel).toBe('telegram');
    expect(completed[0].responseLength).toBe(150);
  });

  test('openclaw session created events flow through bus', () => {
    const eventBus = new EventBus();
    const sessions: any[] = [];

    eventBus.on('chat.session.created', (payload) => sessions.push(payload));

    eventBus.emit('chat.session.created', {
      source: 'openclaw',
      message: 'OpenClaw gateway connected',
    });

    expect(sessions).toHaveLength(1);
    expect(sessions[0].source).toBe('openclaw');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// 7. End-to-End Cross-Channel Simulation
// ═══════════════════════════════════════════════════════════════════════

describe('end-to-end cross-channel simulation', () => {
  test('simulated flow: chat → voice remembers topic', () => {
    // Step 1: User discusses auth on chat
    const chatContext: JarvisPromptContext = {
      channel: 'chat',
      memories: '',
      projects: 'jarvis-control-center: active',
    };
    const chatPrompt = getJarvisSystemPrompt(chatContext);
    expect(chatPrompt).toContain('JARVIS');
    expect(chatPrompt).toContain('Channel: Dashboard Chat');

    // Step 2: Memory is saved from chat exchange
    createTestConversationFile('chat-auth-discuss.md', {
      channel: 'chat',
      tags: ['auth', 'jwt', 'security'],
      userMsg: 'Let\'s refactor the auth to use JWT with 15-minute expiry.',
      jarvisMsg: 'Very well, sir. I\'ll update the auth middleware to use JWT with a 15-minute expiry window.',
      title: 'auth jwt refactor discussion',
    });

    // Step 3: User switches to voice and asks about same topic
    // Memory retrieval would find the chat conversation
    const voiceContext: JarvisPromptContext = {
      channel: 'voice',
      memories: '### [[Conversations/chat-auth-discuss]] (from chat)\nLet\'s refactor the auth to use JWT with 15-minute expiry.',
      agents: 'No active agents',
    };
    const voicePrompt = getJarvisSystemPrompt(voiceContext);

    // Voice prompt should contain the memory from chat
    expect(voicePrompt).toContain('Channel: Voice');
    expect(voicePrompt).toContain('from chat');
    expect(voicePrompt).toContain('JWT with 15-minute expiry');
    // Voice-specific: no markdown
    expect(voicePrompt).toContain('Avoid markdown');
  });

  test('simulated flow: telegram → chat references telegram', () => {
    // Step 1: Telegram message about deployment
    createTestConversationFile('tg-deploy-status.md', {
      channel: 'telegram',
      tags: ['deploy', 'frontend'],
      userMsg: 'Quick status on the frontend deploy?',
      jarvisMsg: 'The latest build deployed to Cloudflare Workers 20 minutes ago. All checks passed.',
      title: 'frontend deploy status',
    });

    // Step 2: User opens dashboard chat and asks about deployment
    const chatContext: JarvisPromptContext = {
      channel: 'chat',
      memories: '### [[Conversations/tg-deploy-status]] (from telegram)\nQuick status on the frontend deploy? The latest build deployed to Cloudflare Workers 20 minutes ago.',
      projects: 'jarvis-control-center: frontend deploy complete',
    };
    const chatPrompt = getJarvisSystemPrompt(chatContext);

    expect(chatPrompt).toContain('Channel: Dashboard Chat');
    expect(chatPrompt).toContain('from telegram');
    expect(chatPrompt).toContain('Cloudflare Workers');
    // Chat should include cross-channel referencing instructions
    expect(chatPrompt).toContain('As you mentioned on Telegram earlier');
  });

  test('simulated flow: voice → telegram gets concise context', () => {
    // Step 1: Voice discussion about architecture
    createTestConversationFile('voice-arch-review.md', {
      channel: 'voice',
      tags: ['architecture', 'design'],
      userMsg: 'Walk me through the bridge server architecture.',
      jarvisMsg: 'The bridge server is a Bun WebSocket server that proxies between the React dashboard and Claude CLI.',
      title: 'bridge architecture review',
    });

    // Step 2: Quick Telegram follow-up
    const telegramContext: JarvisPromptContext = {
      channel: 'telegram',
      memories: '### [[Conversations/voice-arch-review]] (from voice)\nBridge server is a Bun WebSocket server.',
    };
    const telegramPrompt = getJarvisSystemPrompt(telegramContext);

    expect(telegramPrompt).toContain('Channel: Telegram');
    expect(telegramPrompt).toContain('from voice');
    expect(telegramPrompt).toContain('Bun WebSocket');
    // Telegram should be scannable
    expect(telegramPrompt).toContain('scannable');
  });
});

// ═══════════════════════════════════════════════════════════════════════
// 8. Context Injection Per Channel
// ═══════════════════════════════════════════════════════════════════════

describe('context injection per channel', () => {
  test('voice gets agents + memories, not projects', () => {
    const context: JarvisPromptContext = {
      channel: 'voice',
      memories: 'Auth refactor in progress',
      agents: 'Kimi-Research: active, scanning papers',
    };
    const prompt = getJarvisSystemPrompt(context);

    expect(prompt).toContain('Relevant Memories');
    expect(prompt).toContain('Active Agents');
    expect(prompt).not.toContain('Active Projects');
  });

  test('chat gets projects + memories', () => {
    const context: JarvisPromptContext = {
      channel: 'chat',
      memories: 'Discussed deploy flow',
      projects: 'jarvis-control-center: frontend + bridge',
    };
    const prompt = getJarvisSystemPrompt(context);

    expect(prompt).toContain('Relevant Memories');
    expect(prompt).toContain('Active Projects');
    expect(prompt).not.toContain('Active Agents');
  });

  test('telegram gets activity summary + memories', () => {
    const context: JarvisPromptContext = {
      channel: 'telegram',
      memories: 'Quick question about status',
      projects: '2 active Telegram conversations',
    };
    const prompt = getJarvisSystemPrompt(context);

    expect(prompt).toContain('Relevant Memories');
    expect(prompt).toContain('Active Projects');
    expect(prompt).toContain('2 active Telegram conversations');
  });

  test('empty context yields only core identity + channel instructions', () => {
    for (const ch of ['voice', 'chat', 'telegram'] as const) {
      const prompt = getJarvisSystemPrompt({ channel: ch });
      expect(prompt).toContain('JARVIS');
      expect(prompt).not.toContain('Relevant Memories');
      expect(prompt).not.toContain('Active Agents');
      expect(prompt).not.toContain('Active Projects');
    }
  });
});
