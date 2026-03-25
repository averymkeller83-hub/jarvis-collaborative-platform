/**
 * Conversation Memory Module
 *
 * Saves conversation exchanges to Obsidian Vault as structured markdown files.
 * Extracts key facts/decisions from <memory> tags and persists them to Knowledge/.
 *
 * Usage: Imported by bridge/server.ts for voice and chat pipelines.
 */

import { join } from 'path';
import { mkdirSync, writeFileSync, readFileSync, existsSync, appendFileSync } from 'fs';

const VAULT_PATH = join(process.env.HOME || '~', 'Documents', 'Obsidian Vault');
const JARVIS_DIR = join(VAULT_PATH, 'Jarvis');
const CONVERSATIONS_DIR = join(JARVIS_DIR, 'Conversations');
const KNOWLEDGE_DIR = join(JARVIS_DIR, 'Knowledge');

/** Active session tracking: conversationId → filename */
const activeSessions = new Map<string, string>();

/** Slugify a string for use in filenames */
function slugify(text: string, maxLen = 50): string {
  return text
    .toLowerCase()
    .replace(/_/g, '-')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim()
    .slice(0, maxLen)
    .replace(/-$/, '');
}

/** Format a Date as YYYY-MM-DD-HH-mm */
function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}-${pad(date.getMinutes())}`;
}

/** Auto-extract simple tags from text content */
function extractTags(text: string): string[] {
  const tags = new Set<string>();
  const keywords = [
    'project', 'bug', 'feature', 'deploy', 'security', 'auth',
    'database', 'api', 'frontend', 'backend', 'test', 'config',
    'research', 'agent', 'memory', 'voice', 'jarvis', 'kimi',
  ];
  const lower = text.toLowerCase();
  for (const kw of keywords) {
    if (lower.includes(kw)) tags.add(kw);
  }
  return Array.from(tags);
}

/** Extract wiki-link references to projects/agents from text */
function extractRelated(text: string): string[] {
  const related = new Set<string>();

  // Match explicit [[wiki-links]] in the text
  const wikiLinkRegex = /\[\[([^\]]+)\]\]/g;
  let match;
  while ((match = wikiLinkRegex.exec(text)) !== null) {
    related.add(`[[${match[1]}]]`);
  }

  // Match known project/agent references
  const knownEntities = [
    'jarvis-control-center', 'etsy-habit-tracker', 'openclaw',
    'kimi', 'ruflow', 'ruflo',
  ];
  const lower = text.toLowerCase();
  for (const entity of knownEntities) {
    if (lower.includes(entity)) {
      related.add(`[[${entity}]]`);
    }
  }

  return Array.from(related);
}

/** Ensure vault directories exist */
function ensureDirs(): void {
  try {
    mkdirSync(CONVERSATIONS_DIR, { recursive: true });
    mkdirSync(KNOWLEDGE_DIR, { recursive: true });
  } catch (err) {
    console.error('[ConversationMemory] Failed to ensure directories:', err);
  }
}

/** Channel on which the conversation took place */
export type ConversationChannel = 'voice' | 'chat' | 'telegram';

/**
 * Save a user/JARVIS exchange to the Obsidian Vault.
 *
 * If the conversationId has an active session file, appends to it.
 * Otherwise creates a new file.
 *
 * @param channel - The communication channel (voice, chat, telegram). Defaults to 'chat'.
 */
export function saveExchange(
  conversationId: string,
  userMessage: string,
  assistantMessage: string,
  channel: ConversationChannel = 'chat',
): void {
  try {
    ensureDirs();

    const existingFile = activeSessions.get(conversationId);

    if (existingFile && existsSync(join(CONVERSATIONS_DIR, existingFile))) {
      // Append to existing conversation file
      const appendContent = [
        '',
        '---',
        '',
        '## User',
        '',
        userMessage,
        '',
        '## JARVIS',
        '',
        assistantMessage,
      ].join('\n');

      appendFileSync(join(CONVERSATIONS_DIR, existingFile), appendContent, 'utf-8');
      console.log(`[ConversationMemory] Appended exchange to ${existingFile}`);
    } else {
      // Create new conversation file
      const now = new Date();
      const timestamp = formatTimestamp(now);
      const topic = slugify(userMessage.split('\n')[0] || 'conversation');
      const filename = `${timestamp}-${topic}.md`;

      const allText = `${userMessage} ${assistantMessage}`;
      const tags = extractTags(allText);
      const related = extractRelated(allText);
      const tagsYaml = tags.map((t) => `"${t}"`).join(', ');
      const relatedYaml = related.length > 0
        ? `\nrelated:\n${related.map((r) => `  - '${r}'`).join('\n')}`
        : '';

      const md = [
        '---',
        'type: conversation',
        `title: "${topic.replace(/-/g, ' ')}"`,
        `created: "${now.toISOString()}"`,
        `channel: "${channel}"`,
        `tags: [${tagsYaml}]`,
        `conversationId: "${conversationId}"`,
        relatedYaml,
        '---',
        '',
        `# ${topic.replace(/-/g, ' ')}`,
        '',
        '## User',
        '',
        userMessage,
        '',
        '## JARVIS',
        '',
        assistantMessage,
      ]
        .filter((line) => line !== undefined)
        .join('\n');

      writeFileSync(join(CONVERSATIONS_DIR, filename), md, 'utf-8');
      activeSessions.set(conversationId, filename);
      console.log(`[ConversationMemory] Created conversation file: ${filename}`);
    }
  } catch (err) {
    console.error('[ConversationMemory] Failed to save exchange:', err);
  }
}

/**
 * Extract <memory> tags from response text and save to Knowledge/ directory.
 * Returns the clean text with memory tags removed, plus the extracted memories.
 */
export function extractAndSaveMemories(
  text: string,
): { cleanText: string; memories: { key: string; content: string }[] } {
  const memories: { key: string; content: string }[] = [];
  const regex = /<memory\s+key="([^"]+)">([\s\S]*?)<\/memory>/g;
  let match;

  while ((match = regex.exec(text)) !== null) {
    memories.push({ key: match[1], content: match[2].trim() });
  }

  if (memories.length === 0) {
    return { cleanText: text, memories: [] };
  }

  const cleanText = text.replace(/<memory\s+key="[^"]+">[\s\S]*?<\/memory>/g, '').trim();

  // Save each memory to Knowledge/
  ensureDirs();
  for (const mem of memories) {
    try {
      const filename = `${slugify(mem.key, 80)}.md`;
      const now = new Date();
      const md = [
        '---',
        'type: knowledge',
        `title: "${mem.key.replace(/_/g, ' ')}"`,
        `created: "${now.toISOString()}"`,
        `tags: [memory, auto-extracted]`,
        '---',
        '',
        mem.content,
      ].join('\n');

      writeFileSync(join(KNOWLEDGE_DIR, filename), md, 'utf-8');
      console.log(`[ConversationMemory] Saved memory to Knowledge/${filename}`);
    } catch (err) {
      console.error(`[ConversationMemory] Failed to save memory "${mem.key}":`, err);
    }
  }

  return { cleanText, memories };
}

/**
 * Get the active session filename for a conversation, if any.
 */
export function getActiveSession(conversationId: string): string | null {
  return activeSessions.get(conversationId) || null;
}

/**
 * Clear a session from tracking (e.g., when conversation ends).
 */
export function clearSession(conversationId: string): void {
  activeSessions.delete(conversationId);
}
