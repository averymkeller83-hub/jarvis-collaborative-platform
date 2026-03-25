/**
 * Memory Retrieval Module
 *
 * Scans Knowledge/ and Conversations/ directories in the Obsidian Vault
 * for relevant context using keyword matching against file content and
 * front matter tags. Returns formatted context strings with [[wiki-links]]
 * to source files.
 *
 * Usage: Imported by bridge/server.ts for injecting memory context into prompts.
 */

import { join } from 'path';
import { readdirSync, readFileSync, existsSync, statSync } from 'fs';

const VAULT_PATH = join(process.env.HOME || '~', 'Documents', 'Obsidian Vault');
const JARVIS_DIR = join(VAULT_PATH, 'Jarvis');
const KNOWLEDGE_DIR = join(JARVIS_DIR, 'Knowledge');
const CONVERSATIONS_DIR = join(JARVIS_DIR, 'Conversations');

const MAX_CONTEXT_CHARS = 4000;

interface MemoryFile {
  filename: string;
  dir: string;
  frontMatter: Record<string, any>;
  body: string;
  modifiedAt: number;
}

/** Parse YAML front matter and body from a markdown file */
function parseFrontMatter(content: string): { frontMatter: Record<string, any>; body: string } {
  const frontMatter: Record<string, any> = {};

  if (!content.startsWith('---')) {
    return { frontMatter, body: content };
  }

  const endIdx = content.indexOf('---', 3);
  if (endIdx === -1) {
    return { frontMatter, body: content };
  }

  const yamlBlock = content.slice(3, endIdx).trim();
  const body = content.slice(endIdx + 3).trim();

  for (const line of yamlBlock.split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    let value = line.slice(colonIdx + 1).trim();
    // Strip surrounding quotes
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    // Parse bracket arrays: [tag1, tag2]
    if (value.startsWith('[') && value.endsWith(']')) {
      frontMatter[key] = value
        .slice(1, -1)
        .split(',')
        .map((t) => t.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    } else {
      frontMatter[key] = value;
    }
  }

  return { frontMatter, body };
}

/** Read all markdown files from a directory */
function readDir(dirPath: string): MemoryFile[] {
  if (!existsSync(dirPath)) return [];

  const files: MemoryFile[] = [];
  try {
    const entries = readdirSync(dirPath).filter((f) => f.endsWith('.md') && !f.startsWith('_'));
    for (const filename of entries) {
      try {
        const filePath = join(dirPath, filename);
        const content = readFileSync(filePath, 'utf-8');
        const stat = statSync(filePath);
        const { frontMatter, body } = parseFrontMatter(content);
        const dirName = dirPath === KNOWLEDGE_DIR ? 'Knowledge' : 'Conversations';
        files.push({ filename, dir: dirName, frontMatter, body, modifiedAt: stat.mtimeMs });
      } catch {
        // Skip unreadable files
      }
    }
  } catch (err) {
    console.error(`[MemoryRetrieval] Failed to read directory ${dirPath}:`, err);
  }

  return files;
}

/** Score a file's relevance to a query using keyword matching */
function scoreRelevance(file: MemoryFile, queryTerms: string[]): number {
  let score = 0;
  const lowerBody = file.body.toLowerCase();
  const lowerFilename = file.filename.toLowerCase();
  const tags: string[] = Array.isArray(file.frontMatter.tags) ? file.frontMatter.tags : [];
  const lowerTags = tags.map((t) => t.toLowerCase());
  const lowerTitle = ((file.frontMatter.title as string) || '').toLowerCase();

  for (const term of queryTerms) {
    // Tag match (highest weight)
    if (lowerTags.some((t) => t.includes(term))) score += 3;
    // Title match
    if (lowerTitle.includes(term)) score += 2;
    // Filename match
    if (lowerFilename.includes(term)) score += 2;
    // Body match
    if (lowerBody.includes(term)) score += 1;
  }

  // Slight recency bonus for conversation files with channel metadata
  // (ensures cross-channel memories surface naturally)
  if (file.frontMatter.channel) {
    score += 0.5;
  }

  return score;
}

/** Tokenize a query into lowercase search terms */
function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

/**
 * Scan Knowledge/ and Conversations/ for files relevant to a query.
 * Uses keyword matching against file content and front matter tags.
 * Returns a formatted context string (max 4000 chars) with [[wiki-links]] to source files.
 */
export function getRelevantMemories(query: string, limit: number = 5): string {
  const queryTerms = tokenize(query);
  if (queryTerms.length === 0) return '';

  const allFiles = [...readDir(KNOWLEDGE_DIR), ...readDir(CONVERSATIONS_DIR)];

  const scored = allFiles
    .map((file) => ({ file, score: scoreRelevance(file, queryTerms) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  if (scored.length === 0) return '';

  let totalChars = 0;
  const entries: string[] = [];

  for (const { file } of scored) {
    if (totalChars >= MAX_CONTEXT_CHARS) break;

    const name = file.filename.replace('.md', '');
    const wikiLink = `[[${file.dir}/${name}]]`;
    const remaining = MAX_CONTEXT_CHARS - totalChars;
    const snippet = file.body.length > remaining ? file.body.slice(0, remaining) + '...' : file.body;

    // Include channel source so JARVIS can reference cross-channel context naturally
    const channel = file.frontMatter.channel as string | undefined;
    const channelLabel = channel ? ` (from ${channel})` : '';
    entries.push(`### ${wikiLink}${channelLabel}\n${snippet}`);
    totalChars += snippet.length;
  }

  console.log(`[MemoryRetrieval] Found ${scored.length} relevant memories for query "${query.slice(0, 50)}"`);
  return entries.join('\n\n');
}

/**
 * Return summaries of the N most recent conversations.
 * Sorted by file modification time (newest first).
 */
export function getRecentConversations(count: number = 5): string {
  const files = readDir(CONVERSATIONS_DIR)
    .sort((a, b) => b.modifiedAt - a.modifiedAt)
    .slice(0, count);

  if (files.length === 0) return '';

  const summaries: string[] = [];

  for (const file of files) {
    const name = file.filename.replace('.md', '');
    const wikiLink = `[[Conversations/${name}]]`;
    const title = (file.frontMatter.title as string) || name;
    const created = (file.frontMatter.created as string) || '';
    const channel = (file.frontMatter.channel as string) || '';
    const channelTag = channel ? ` [${channel}]` : '';

    // Extract first ~200 chars of body as a summary
    const preview = file.body.slice(0, 200).replace(/\n/g, ' ').trim();
    const summary = preview.length < file.body.length ? preview + '...' : preview;

    summaries.push(`- **${title}**${channelTag} (${created}) ${wikiLink}\n  ${summary}`);
  }

  console.log(`[MemoryRetrieval] Retrieved ${files.length} recent conversations`);
  return summaries.join('\n');
}

/**
 * Read all files in Knowledge/ tagged with "preference" and return them.
 */
export function getUserPreferences(): string {
  const files = readDir(KNOWLEDGE_DIR);

  const preferenceFiles = files.filter((file) => {
    const tags: string[] = Array.isArray(file.frontMatter.tags) ? file.frontMatter.tags : [];
    return tags.some((t) => t.toLowerCase() === 'preference');
  });

  if (preferenceFiles.length === 0) return '';

  const entries: string[] = [];

  for (const file of preferenceFiles) {
    const name = file.filename.replace('.md', '');
    const wikiLink = `[[Knowledge/${name}]]`;
    entries.push(`### ${wikiLink}\n${file.body}`);
  }

  console.log(`[MemoryRetrieval] Found ${preferenceFiles.length} user preference files`);
  return entries.join('\n\n');
}
