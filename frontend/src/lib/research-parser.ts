// Auto-detection + parsing for research messages from Kimi Claw

const CASUAL_REPLIES = new Set([
  'ok', 'okay', 'thanks', 'thank you', 'got it', 'sure', 'yes', 'no',
  'yep', 'nope', 'cool', 'nice', 'great', 'good', 'fine', 'lol', 'haha',
  'hi', 'hello', 'hey', 'bye', 'goodbye',
]);

const SECTION_LABELS = /(?:^|\n)\s*(?:Summary|Findings|Key Points|Analysis|Conclusion|Sources|Results)\s*:/im;

const RESEARCH_KEYWORDS = /\b(?:research|findings|analysis|report|investigation|study)\b/i;

const HEADING_RE = /^#{1,3}\s+\S/m;

function isOnlyEmojiOrCasual(text: string): boolean {
  const stripped = text.replace(/[\s\p{Emoji_Presentation}\p{Emoji}\uFE0F\u200D]+/gu, '').toLowerCase().trim();
  if (stripped.length === 0) return true;
  return CASUAL_REPLIES.has(stripped);
}

const RESEARCH_COMPLETE_RE = /\bresearch\s+complete\b/i;

/** Returns true if a message looks like a research finding */
export function isResearchMessage(text: string): boolean {
  if (!text || text.length < 50) return false;
  if (isOnlyEmojiOrCasual(text)) return false;

  // Contains "research complete"
  if (RESEARCH_COMPLETE_RE.test(text)) return true;

  // Has markdown heading
  if (HEADING_RE.test(text)) return true;

  // Has structured section labels
  if (SECTION_LABELS.test(text)) return true;

  // Any substantial message (200+ chars) from a research bot is likely research
  if (text.length >= 200) return true;

  // Shorter message with research keywords
  if (RESEARCH_KEYWORDS.test(text)) return true;

  return false;
}

/** Extract structured data from a research message */
export function parseResearchMessage(text: string): {
  title: string;
  summary: string;
  content: string;
  tags: string[];
} {
  const lines = text.split('\n');

  // Title: first markdown heading, or first non-empty line (truncated)
  let title = '';
  for (const line of lines) {
    const headingMatch = line.match(/^#{1,3}\s+(.+)/);
    if (headingMatch) {
      title = headingMatch[1].trim();
      break;
    }
  }
  if (!title) {
    const firstLine = lines.find((l) => l.trim().length > 0)?.trim() || 'Untitled Research';
    title = firstLine.length > 100 ? firstLine.slice(0, 97) + '...' : firstLine;
  }

  // Summary: "Summary:" section content, or first paragraph up to 300 chars
  let summary = '';
  const summaryMatch = text.match(/(?:^|\n)\s*Summary\s*:\s*([^\n](?:[\s\S]*?)?)(?=\n\s*(?:#{1,3}\s|\w+\s*:)|\n\n|$)/i);
  if (summaryMatch) {
    summary = summaryMatch[1].trim().slice(0, 300);
  } else {
    // First paragraph (after any heading)
    let inContent = false;
    const paragraphLines: string[] = [];
    for (const line of lines) {
      if (line.match(/^#{1,3}\s+/)) {
        inContent = true;
        continue;
      }
      if (inContent || !line.match(/^#{1,3}\s+/)) {
        if (line.trim().length === 0 && paragraphLines.length > 0) break;
        if (line.trim().length > 0) {
          inContent = true;
          paragraphLines.push(line.trim());
        }
      }
    }
    summary = paragraphLines.join(' ').slice(0, 300);
  }

  // Tags: extract #hashtags + infer from keywords
  const tags = new Set<string>();

  // Explicit hashtags
  const hashtagMatches = text.match(/#(\w{2,})/g);
  if (hashtagMatches) {
    for (const tag of hashtagMatches) {
      // Skip markdown headings (## )
      tags.add(tag.slice(1).toLowerCase());
    }
  }

  // Infer tags from keywords
  const keywordMap: Record<string, string> = {
    'artificial intelligence': 'ai',
    'machine learning': 'ml',
    'deep learning': 'deep-learning',
    'natural language': 'nlp',
    'blockchain': 'blockchain',
    'cryptocurrency': 'crypto',
    'cybersecurity': 'security',
    'automation': 'automation',
    'cloud computing': 'cloud',
    'data science': 'data-science',
    'web development': 'webdev',
    'api': 'api',
  };

  const lowerText = text.toLowerCase();
  for (const [keyword, tag] of Object.entries(keywordMap)) {
    if (lowerText.includes(keyword)) {
      tags.add(tag);
    }
  }

  // Also check single-word keyword matches
  if (/\bAI\b/.test(text)) tags.add('ai');
  if (/\bLLM\b/i.test(text)) tags.add('llm');
  if (/\bGPT\b/i.test(text)) tags.add('gpt');
  if (/\bClaude\b/i.test(text)) tags.add('claude');

  return {
    title,
    summary,
    content: text,
    tags: Array.from(tags).slice(0, 10),
  };
}
