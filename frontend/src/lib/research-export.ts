// Export research sessions as Markdown and PDF
import type { ResearchSession } from '@/types';

/** Download a research session as a Markdown file with YAML frontmatter */
export function exportAsMarkdown(session: ResearchSession): void {
  const date = new Date(session.created_at).toISOString().split('T')[0];
  const tagsYaml = session.tags.length > 0
    ? `tags: [${session.tags.map((t) => `"${t}"`).join(', ')}]`
    : 'tags: []';

  const md = [
    '---',
    `title: "${session.title.replace(/"/g, '\\"')}"`,
    tagsYaml,
    `date: ${date}`,
    `status: ${session.status}`,
    `source: ${session.source}`,
    '---',
    '',
    `# ${session.title}`,
    '',
    session.summary ? `## Summary\n\n${session.summary}\n` : '',
    session.content ? `## Content\n\n${session.content}\n` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slugify(session.title)}-${date}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Open a styled HTML print view for saving as PDF via browser print dialog */
export function exportAsPdf(session: ResearchSession): void {
  const date = new Date(session.created_at).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const tagsHtml = session.tags.length > 0
    ? `<div class="tags">${session.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join(' ')}</div>`
    : '';

  const contentHtml = escapeHtml(session.content || 'No content')
    .replace(/\n/g, '<br>');

  const summaryHtml = session.summary
    ? `<div class="summary"><strong>Summary:</strong> ${escapeHtml(session.summary)}</div>`
    : '';

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(session.title)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Georgia, 'Times New Roman', serif; color: #1a1a1a; max-width: 700px; margin: 0 auto; padding: 40px 24px; line-height: 1.6; }
    .header { border-bottom: 2px solid #333; padding-bottom: 16px; margin-bottom: 24px; }
    h1 { font-size: 24px; margin-bottom: 8px; }
    .meta { font-size: 13px; color: #666; }
    .meta span { margin-right: 16px; }
    .tags { margin-top: 8px; }
    .tag { display: inline-block; background: #e8e8f0; color: #444; padding: 2px 10px; border-radius: 12px; font-size: 12px; margin-right: 6px; font-family: sans-serif; }
    .summary { background: #f5f5f8; border-left: 3px solid #6366f1; padding: 12px 16px; margin-bottom: 20px; font-size: 14px; color: #333; }
    .content { font-size: 15px; color: #222; white-space: pre-wrap; }
    @media print {
      body { padding: 20px; }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(session.title)}</h1>
    <div class="meta">
      <span>${date}</span>
      <span>Status: ${session.status}</span>
      <span>Source: ${session.source}</span>
    </div>
    ${tagsHtml}
  </div>
  ${summaryHtml}
  <div class="content">${contentHtml}</div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    win.addEventListener('load', () => {
      win.print();
    });
  }
  // Clean up after a delay
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
