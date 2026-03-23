import { Hono } from 'hono';
import type { Env } from '../index';

export const taskRoutes = new Hono<{ Bindings: Env }>();

const DISCORD_API = 'https://discord.com/api/v10';

// Helper: ask the bot in Discord to plan a task
async function askDiscordBot(botToken: string, channelId: string, prompt: string, timeoutMs = 30000): Promise<string> {
  // Send the prompt to Discord
  const sendRes = await fetch(`${DISCORD_API}/channels/${channelId}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bot ${botToken}`,
    },
    body: JSON.stringify({ content: prompt }),
  });

  if (!sendRes.ok) throw new Error('Failed to send to Discord');
  const sentMsg = await sendRes.json() as { id: string };

  // Poll for bot reply
  const maxAttempts = Math.ceil(timeoutMs / 1000);
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 1000));

    const pollRes = await fetch(
      `${DISCORD_API}/channels/${channelId}/messages?after=${sentMsg.id}&limit=5`,
      { headers: { 'Authorization': `Bot ${botToken}` } }
    );

    if (!pollRes.ok) continue;

    const msgs = await pollRes.json() as { id: string; content: string; author: { bot?: boolean } }[];
    const reply = msgs.find((m) => m.author.bot && m.content.length > 0);

    if (reply) {
      // Wait a bit more to see if content is still being edited
      await new Promise((r) => setTimeout(r, 1500));
      const checkRes = await fetch(
        `${DISCORD_API}/channels/${channelId}/messages?after=${sentMsg.id}&limit=5`,
        { headers: { 'Authorization': `Bot ${botToken}` } }
      );
      if (checkRes.ok) {
        const checkMsgs = await checkRes.json() as { id: string; content: string; author: { bot?: boolean } }[];
        const finalReply = checkMsgs.find((m) => m.author.bot && m.content.length > 0);
        return finalReply?.content || reply.content;
      }
      return reply.content;
    }
  }

  throw new Error('No bot response received');
}

// POST /api/tasks — Create a task with AI-generated plan via Discord bot
taskRoutes.post('/', async (c) => {
  const { description, project_id } = await c.req.json<{ description: string; project_id?: string }>();
  const botToken = c.env.DISCORD_BOT_TOKEN;
  const channelId = c.env.DISCORD_CHANNEL_ID;

  if (!botToken || !channelId) {
    return c.json({ error: 'Discord credentials not configured' }, 500);
  }

  const taskId = `task-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const projId = project_id || 'general';

  // Ask the Discord bot to plan the task
  const planPrompt = `Plan this task into concrete steps. Respond ONLY with valid JSON:\n{"summary":"Brief summary","steps":[{"title":"Step title","description":"What to do"}]}\n\nTask: ${description}`;

  let plan: { summary: string; steps: { title: string; description: string }[] };

  try {
    const botReply = await askDiscordBot(botToken, channelId, planPrompt, 45000);
    // Clean markdown code blocks if present
    const cleaned = botReply.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    plan = JSON.parse(cleaned);
  } catch {
    // Fallback: create a simple single-step plan if bot can't respond with JSON
    plan = {
      summary: description,
      steps: [{ title: 'Complete task', description: description }],
    };
  }

  // Store task
  await c.env.DB.prepare(
    'INSERT INTO tasks (id, description, project_id, status, plan_summary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(taskId, description, projId, 'planned', plan.summary, now, now).run();

  // Store steps
  for (let i = 0; i < plan.steps.length; i++) {
    const step = plan.steps[i];
    const stepId = `step-${crypto.randomUUID().slice(0, 8)}`;
    await c.env.DB.prepare(
      'INSERT INTO task_steps (id, task_id, step_number, title, description, status) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(stepId, taskId, i + 1, step.title, step.description, 'pending').run();
  }

  const task = await getTaskWithSteps(c.env.DB, taskId);
  return c.json(task, 201);
});

// POST /api/tasks/:id/execute — Execute the next pending step via Discord bot
taskRoutes.post('/:id/execute', async (c) => {
  const taskId = c.req.param('id');
  const botToken = c.env.DISCORD_BOT_TOKEN;
  const channelId = c.env.DISCORD_CHANNEL_ID;

  if (!botToken || !channelId) {
    return c.json({ error: 'Discord credentials not configured' }, 500);
  }

  const task = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
  if (!task) return c.json({ error: 'Task not found' }, 404);

  const nextStep = await c.env.DB.prepare(
    'SELECT * FROM task_steps WHERE task_id = ? AND status = ? ORDER BY step_number ASC LIMIT 1'
  ).bind(taskId, 'pending').first();

  if (!nextStep) return c.json({ error: 'No pending steps remaining' }, 400);

  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'UPDATE task_steps SET status = ?, started_at = ? WHERE id = ?'
  ).bind('running', now, nextStep.id).run();

  await c.env.DB.prepare(
    'UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?'
  ).bind('executing', now, taskId).run();

  try {
    const stepPrompt = `Execute this step for task "${task.description}":\nStep ${nextStep.step_number}: ${nextStep.title}\n${nextStep.description}\n\nProvide a clear, actionable result.`;
    const output = await askDiscordBot(botToken, channelId, stepPrompt, 45000);

    const completedAt = new Date().toISOString();

    await c.env.DB.prepare(
      'UPDATE task_steps SET status = ?, output = ?, completed_at = ? WHERE id = ?'
    ).bind('completed', output, completedAt, nextStep.id).run();

    const remaining = await c.env.DB.prepare(
      'SELECT COUNT(*) as count FROM task_steps WHERE task_id = ? AND status = ?'
    ).bind(taskId, 'pending').first();

    if (remaining && (remaining.count as number) === 0) {
      await c.env.DB.prepare(
        'UPDATE tasks SET status = ?, updated_at = ?, completed_at = ? WHERE id = ?'
      ).bind('completed', completedAt, completedAt, taskId).run();
    } else {
      await c.env.DB.prepare(
        'UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?'
      ).bind('planned', completedAt, taskId).run();
    }

    return c.json({
      step_id: nextStep.id,
      step_number: nextStep.step_number,
      title: nextStep.title,
      status: 'completed',
      output,
    });
  } catch {
    await c.env.DB.prepare(
      'UPDATE task_steps SET status = ? WHERE id = ?'
    ).bind('failed', nextStep.id).run();
    return c.json({ error: 'Step execution failed — bot did not respond' }, 500);
  }
});

// GET /api/tasks
taskRoutes.get('/', async (c) => {
  const projectId = c.req.query('projectId');
  let sql = 'SELECT * FROM tasks WHERE 1=1';
  const params: string[] = [];

  if (projectId) { sql += ' AND project_id = ?'; params.push(projectId); }
  sql += ' ORDER BY created_at DESC';

  const { results } = await c.env.DB.prepare(sql).bind(...params).all();
  return c.json(results || []);
});

// GET /api/tasks/:id
taskRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const task = await getTaskWithSteps(c.env.DB, id);
  if (!task) return c.json({ error: 'Task not found' }, 404);
  return c.json(task);
});

async function getTaskWithSteps(db: D1Database, taskId: string) {
  const task = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
  if (!task) return null;

  const { results: steps } = await db.prepare(
    'SELECT * FROM task_steps WHERE task_id = ? ORDER BY step_number ASC'
  ).bind(taskId).all();

  return { ...task, steps: steps || [] };
}
