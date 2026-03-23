import { Hono } from 'hono';
import type { Env } from '../index';

const FISH_TTS_URL = 'https://api.fish.audio/v1/tts';
const FISH_API_KEY = 'd56e2277167f49f79a91447dafad5e3b';
const FISH_VOICE_ID = '612b878b113047d9a770c069c8b4fdfe'; // JARVIS (MCU)

export const ttsRoutes = new Hono<{ Bindings: Env }>();

ttsRoutes.post('/speak', async (c) => {
  const body = await c.req.json<{ text?: string }>();
  const text = body.text?.trim();
  if (!text) return c.json({ error: 'text is required' }, 400);

  const res = await fetch(FISH_TTS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${FISH_API_KEY}`,
      'Content-Type': 'application/json',
      model: 's1',
    },
    body: JSON.stringify({
      text,
      reference_id: FISH_VOICE_ID,
      format: 'mp3',
      mp3_bitrate: 128,
      latency: 'balanced',
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    return c.json({ error: 'TTS failed', details: err }, 502);
  }

  return new Response(res.body, {
    headers: {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'no-store',
    },
  });
});
