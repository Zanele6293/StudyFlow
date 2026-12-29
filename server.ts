import express from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import * as cheerio from 'cheerio';
import ical from 'node-ical';
import dns from 'dns/promises';
import net from 'net';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Shared Gemini client (default API version, User-Agent required)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta audio client for transcription & TTS
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/mp4',
  'audio/m4a',
  'audio/ogg',
]);

// Curated motivational & focus YouTube catalog (strictly allowlisted https://www.youtube.com URLs)
const YOUTUBE_NUDGE_CATALOG = [
  {
    id: 'focus-reset',
    videoId: 'arj7oStGLkU',
    title: 'Inside the mind of a master procrastinator',
    channelName: 'TED · Tim Urban',
    duration: '14 min',
    tags: ['stall', 'procrastination', 'afternoon'],
    description: 'A humorous, honest reset for when you have been staring at a task without starting.',
  },
  {
    id: 'two-minute-rule',
    videoId: 'TQMbvJNRpLE',
    title: 'How to achieve your most ambitious goals',
    channelName: 'TEDx · Stephen Duneier',
    duration: '15 min',
    tags: ['stall', 'overflow', 'morning'],
    description: 'Breaks overwhelming deadlines into small, immediately winnable next decisions.',
  },
  {
    id: 'deep-work-focus',
    videoId: 'H9B5X8T6F4o',
    title: 'The Science of Setting & Achieving Goals',
    channelName: 'Stanford · Andrew Huberman',
    duration: '12 min',
    tags: ['morning', 'afternoon', 'manual_boost'],
    description: 'Practical neurobiology tools for restarting attention when focus drifts mid-session.',
  },
  {
    id: 'anti-burnout',
    videoId: 'z-IR48Mb3W0',
    title: 'What is depression & how to pace energy',
    channelName: 'TED-Ed · Helen M. Farrell',
    duration: '4 min',
    tags: ['evening', 'overflow', 'fake_completion'],
    description: 'A gentle reminder that sustainable progress beats rushing through checklists.',
  },
  {
    id: 'grit-consistency',
    videoId: 'H14bBuluwB8',
    title: 'Grit: the power of passion and perseverance',
    channelName: 'TED · Angela Lee Duckworth',
    duration: '6 min',
    tags: ['fake_completion', 'stall', 'manual_boost'],
    description: 'Short burst on honest effort and returning to difficult learning blocks.',
  },
];

function sanitizeTextForAI(text: string): { sanitized: string; count: number } {
  let count = 0;
  let result = text;

  const patterns: Array<{ regex: RegExp; replacement: string }> = [
    { regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, replacement: '[EMAIL_REDACTED]' },
    { regex: /\b(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/g, replacement: '[PHONE_REDACTED]' },
    { regex: /\b\d{3}-\d{2}-\d{4}\b/g, replacement: '[ID_REDACTED]' },
    { regex: /\b\d{13,19}\b/g, replacement: '[NUMBER_REDACTED]' },
  ];

  for (const { regex, replacement } of patterns) {
    result = result.replace(regex, () => {
      count += 1;
      return replacement;
    });
  }

  return { sanitized: result, count };
}

function getGeminiErrorStatusAndMessage(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED')) {
    return {
      status: 401,
      message: 'Please check your Gemini API key in Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please wait a moment and try again.',
    };
  }
  if (rawMessage.includes('NOT_FOUND') || rawMessage.includes('404')) {
    return {
      status: 502,
      message: 'The requested Gemini model endpoint was not found.',
    };
  }
  return {
    status: 500,
    message: rawMessage || 'An unexpected error occurred while contacting Gemini.',
  };
}

function ensureApiKey(): string | null {
  if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_API_KEY.trim()) {
    return 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.';
  }
  return null;
}

const app = express();
app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Parse messy text or voice transcript into summary + actionable tasks
app.post('/api/ai/parse-note', async (req, res) => {
  const keyError = ensureApiKey();
  if (keyError) {
    res.status(500).json({ error: keyError });
    return;
  }

  const { rawText, sanitizePII = true, currentDate } = req.body ?? {};
  if (typeof rawText !== 'string' || rawText.trim().length < 5) {
    res.status(400).json({ error: 'Please provide at least a short note or voice transcript to parse.' });
    return;
  }
  if (rawText.length > 15000) {
    res.status(400).json({ error: 'Note text exceeds the 15,000 character limit.' });
    return;
  }

  const safeDate =
    typeof currentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(currentDate)
      ? currentDate
      : new Date().toISOString().slice(0, 10);

  const privacy = sanitizePII ? sanitizeTextForAI(rawText.trim()) : { sanitized: rawText.trim(), count: 0 };

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        `You are Cadence, an academic & personal task organiser. Parse messy, unstructured notes or voice transcripts into:
1. A crisp, descriptive note title (max 6 words).
2. A concise 2–3 sentence executive summary capturing core context and decisions.
3. Actionable tasks extracted from the text, each assigned to:
   - ownerName: whoever owns the task ("Me" if unspecified)
   - dueDate: ISO YYYY-MM-DD computed relative to today (${safeDate}), or "" if no deadline is implied
   - zone: flexible daily buffer zone ("morning" for high-focus analytical/creative work, "afternoon" for collaborative/deep execution, "evening" for reading/review/light wrap-up)
   - difficulty: integer 1 (trivial) to 5 (deep complex effort)
   - priorityLevel: "low" | "medium" | "high" | "critical"
   - estimatedMinutes: realistic duration integer between 10 and 180
   - notes: short context snippet (1 sentence max)
   - sourceSnippet: short verbatim quote/excerpt (max 180 chars) from the input supporting this task
   - priorityReason: brief 1-line reason explaining why this priority/urgency fits (max 120 chars)
   - tag: short category tag like "#Study", "#Project", "#Admin", or "#ExamPrep"
Extract every genuine actionable item, up to 12 tasks. Do not invent tasks that aren't grounded in the text.`,
      input: privacy.sanitized,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            tasks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  notes: { type: 'string' },
                  ownerName: { type: 'string' },
                  dueDate: { type: 'string' },
                  zone: { type: 'string', enum: ['morning', 'afternoon', 'evening'] },
                  difficulty: { type: 'integer' },
                  priorityLevel: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
                  estimatedMinutes: { type: 'integer' },
                  sourceSnippet: { type: 'string' },
                  priorityReason: { type: 'string' },
                  tag: { type: 'string' },
                },
                required: ['title', 'notes', 'ownerName', 'dueDate', 'zone', 'difficulty', 'priorityLevel', 'estimatedMinutes'],
              },
            },
          },
          required: ['title', 'summary', 'tasks'],
        },
      },
    });

    const outputText = interaction.output_text?.trim();
    if (!outputText) {
      res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
      return;
    }

    const parsed = JSON.parse(outputText);
    res.json({
      title: String(parsed.title || 'Captured Note').slice(0, 200),
      summary: String(parsed.summary || '').slice(0, 3000),
      sanitizedText: privacy.sanitized,
      redactedCount: privacy.count,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks.slice(0, 12) : [],
    });
  } catch (err) {
    const { status, message } = getGeminiErrorStatusAndMessage(err);
    res.status(status).json({ error: message });
  }
});

// Synthesize rolling 7-day reflections into a Friday weekly milestone summary
app.post('/api/ai/synthesize-week', async (req, res) => {
  const keyError = ensureApiKey();
  if (keyError) {
    res.status(500).json({ error: keyError });
    return;
  }

  const { reflections, completedTaskTitles = [], weekKey = '', sanitizePII = true } = req.body ?? {};
  if (!Array.isArray(reflections) || reflections.length === 0) {
    res.status(400).json({ error: 'Add at least one reflection entry before generating your weekly synthesis.' });
    return;
  }

  const boundedEntries = reflections.slice(0, 14).map((entry: Record<string, unknown>) => {
    const raw = String(entry.transcript ?? '').slice(0, 2000);
    const clean = sanitizePII ? sanitizeTextForAI(raw).sanitized : raw;
    return {
      dayLabel: String(entry.dayLabel ?? 'Day').slice(0, 20),
      date: String(entry.date ?? '').slice(0, 10),
      moodScore: Number(entry.moodScore ?? 3),
      energyLevel: String(entry.energyLevel ?? 'steady').slice(0, 10),
      transcript: clean,
    };
  });

  const safeCompleted = Array.isArray(completedTaskTitles)
    ? completedTaskTitles.slice(0, 25).map((t) => String(t).slice(0, 120))
    : [];

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        `You are a compassionate metacognitive coach preparing a Friday afternoon weekly milestone synthesis for a student.
Analyze the rolling 7-day reflection entries and completed tasks to produce:
- milestoneSummary: clear 3–4 sentence overview of progress, momentum, and growth this week.
- acquiredSkills: concise list (2–8 items) of concrete technical, study, or personal skills practiced.
- completedObjectives: concise list (2–8 items) of meaningful outcomes reached.
- wellbeingSummary: warm 2–3 sentence emotional & energy check grounded in mood/energy signals.
- burnoutRisk: "low" | "moderate" | "elevated" based honestly on fatigue, stress, or low mood signals.
- encouragementNote: genuine, specific 2-sentence wind-down note encouraging rest and celebrating effort.`,
      input: JSON.stringify({
        weekKey: String(weekKey).slice(0, 16),
        entries: boundedEntries,
        completedTasks: safeCompleted,
      }),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            milestoneSummary: { type: 'string' },
            acquiredSkills: { type: 'array', items: { type: 'string' } },
            completedObjectives: { type: 'array', items: { type: 'string' } },
            wellbeingSummary: { type: 'string' },
            burnoutRisk: { type: 'string', enum: ['low', 'moderate', 'elevated'] },
            encouragementNote: { type: 'string' },
          },
          required: [
            'milestoneSummary',
            'acquiredSkills',
            'completedObjectives',
            'wellbeingSummary',
            'burnoutRisk',
            'encouragementNote',
          ],
        },
      },
    });

    const outputText = interaction.output_text?.trim();
    if (!outputText) {
      res.status(502).json({ error: 'Gemini returned an empty synthesis. Please try again.' });
      return;
    }

    const parsed = JSON.parse(outputText);
    res.json({
      milestoneSummary: String(parsed.milestoneSummary || '').slice(0, 4000),
      acquiredSkills: Array.isArray(parsed.acquiredSkills) ? parsed.acquiredSkills.slice(0, 12).map((s: unknown) => String(s).slice(0, 200)) : [],
      completedObjectives: Array.isArray(parsed.completedObjectives) ? parsed.completedObjectives.slice(0, 12).map((s: unknown) => String(s).slice(0, 200)) : [],
      wellbeingSummary: String(parsed.wellbeingSummary || '').slice(0, 2000),
      burnoutRisk: ['low', 'moderate', 'elevated'].includes(parsed.burnoutRisk) ? parsed.burnoutRisk : 'low',
      encouragementNote: String(parsed.encouragementNote || '').slice(0, 1000),
    });
  } catch (err) {
    const { status, message } = getGeminiErrorStatusAndMessage(err);
    res.status(status).json({ error: message });
  }
});

// Pre-recorded audio transcription via Gemini 3.5 Transcribe (v1beta)
app.post('/api/ai/transcribe', async (req, res) => {
  const keyError = ensureApiKey();
  if (keyError) {
    res.status(500).json({ error: keyError });
    return;
  }

  const { audioBase64, mimeType } = req.body ?? {};
  if (typeof audioBase64 !== 'string' || audioBase64.length < 32) {
    res.status(400).json({ error: 'No audio recording was provided.' });
    return;
  }
  const normalizedMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
  if (!ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)) {
    res.status(400).json({ error: `Unsupported audio format: ${normalizedMime}.` });
    return;
  }

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: normalizedMime,
        },
        {
          type: 'text',
          text: 'Transcribe this audio clearly and accurately with punctuation. Return only the spoken transcript.',
        },
      ],
      store: false,
    });

    const transcript = interaction.output_text?.trim() || '';
    res.json({ transcript });
  } catch (err) {
    const { status, message } = getGeminiErrorStatusAndMessage(err);
    res.status(status).json({ error: message });
  }
});

// Behavioral accountability nudge: match YouTube video + optional Gemini coaching audio note
app.post('/api/nudge/recommend', async (req, res) => {
  const { triggerReason = 'stall', taskTitle = 'your current task', zone = 'morning', generateAudio = false } = req.body ?? {};

  const safeReason = ['stall', 'fake_completion', 'overflow', 'manual_boost'].includes(triggerReason)
    ? triggerReason
    : 'stall';
  const safeTitle = String(taskTitle).slice(0, 140);

  // Pick a targeted video from the verified catalog
  const ranked = [...YOUTUBE_NUDGE_CATALOG].sort((a, b) => {
    const aScore = (a.tags.includes(safeReason) ? 2 : 0) + (a.tags.includes(String(zone)) ? 1 : 0);
    const bScore = (b.tags.includes(safeReason) ? 2 : 0) + (b.tags.includes(String(zone)) ? 1 : 0);
    return bScore - aScore;
  });
  const selectedVideo = ranked[0];

  let coachingMessage =
    safeReason === 'fake_completion'
      ? `Pause for a quick breath before checking off "${safeTitle}". Finishing one honest 10-minute step feels much better than rushing past it.`
      : safeReason === 'overflow'
        ? `"${safeTitle}" slipped into overflow, and that is completely okay. Pick the smallest starting step and slot it into an open gap when you are ready.`
        : `Momentum dips happen to everyone on "${safeTitle}". Take a brief reset, watch this quick reminder, and give it just 10 focused minutes.`;

  let audioBase64: string | null = null;
  let audioError: string | null = null;

  if (process.env.GEMINI_API_KEY?.trim()) {
    try {
      const msgInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'Write a warm, grounded, encouraging 2-sentence study coaching nudge (max 45 words). No exclamation spam, no cheesy slogans, no markdown.',
        input: `Trigger: ${safeReason}. Task: "${safeTitle}". Buffer zone: ${zone}.`,
        store: false,
      });
      if (msgInteraction.output_text?.trim()) {
        coachingMessage = msgInteraction.output_text.trim().slice(0, 320);
      }
    } catch {
      // Keep the grounded fallback coaching text if upstream fails
    }

    if (generateAudio) {
      try {
        const ttsInteraction = await audioAi.interactions.create({
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'text',
              text: coachingMessage,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: 'Warm, calm, encouraging mentor speaking gently to a student',
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ language: 'en-US', voice: 'Kore' }],
          },
          store: false,
        });
        if (ttsInteraction.output_audio?.data) {
          audioBase64 = ttsInteraction.output_audio.data;
        }
      } catch (err) {
        audioError = err instanceof Error ? err.message : 'Unable to generate audio note.';
      }
    }
  }

  res.json({
    coachingMessage,
    video: {
      videoId: selectedVideo.videoId,
      title: selectedVideo.title,
      channelName: selectedVideo.channelName,
      duration: selectedVideo.duration,
      description: selectedVideo.description,
      embedUrl: `https://www.youtube.com/embed/${selectedVideo.videoId}?rel=0`,
      watchUrl: `https://www.youtube.com/watch?v=${selectedVideo.videoId}`,
    },
    audioBase64,
    audioMimeType: audioBase64 ? 'audio/wav' : null,
    audioError,
  });
});

// ---------------------------------------------------------------------------
// StudyFlow Companion: SSRF Guard, URL Extraction, Grounded AI & .ics Sync
// ---------------------------------------------------------------------------
function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (normalized === '::1' || normalized === '0.0.0.0' || normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:')) {
    return true;
  }
  const ipv4 = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
  if (net.isIPv4(ipv4)) {
    const parts = ipv4.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  }
  return false;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please provide a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Local or private network URLs are blocked.');
  }
  if (net.isIP(hostname) && isPrivateOrBlockedIp(hostname)) {
    throw new Error('Private IP addresses are blocked.');
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records.length || records.some((r) => isPrivateOrBlockedIp(r.address))) {
    throw new Error('Target host resolves to a restricted network address.');
  }
  return parsed;
}

async function safeFetchText(rawUrl: string, maxBytes: number): Promise<{ finalUrl: string; text: string }> {
  const url = await assertSafePublicUrl(rawUrl);
  const response = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(9000),
    headers: { 'User-Agent': 'StudyFlowCompanion/1.0 (+read-only)' },
  });

  // Handle a single validated redirect manually so redirect targets pass SSRF check too
  if (response.status >= 300 && response.status < 400) {
    const loc = response.headers.get('location');
    if (!loc) throw new Error('Redirect response missing location.');
    const nextUrl = new URL(loc, url.toString()).toString();
    const checkedNext = await assertSafePublicUrl(nextUrl);
    const redirected = await fetch(checkedNext.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(9000),
      headers: { 'User-Agent': 'StudyFlowCompanion/1.0 (+read-only)' },
    });
    if (!redirected.ok) {
      throw new Error(`Unable to fetch resource (HTTP ${redirected.status}).`);
    }
    const text = await redirected.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error('The remote resource exceeds the maximum allowed size.');
    }
    return { finalUrl: checkedNext.toString(), text };
  }

  if (!response.ok) {
    throw new Error(`Unable to fetch resource (HTTP ${response.status}).`);
  }
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new Error('The remote resource exceeds the maximum allowed size.');
  }
  return { finalUrl: url.toString(), text };
}

function formatInTz(date: Date, timeZone: string): { date: string; time: string } {
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const timeRaw = timeFmt.format(date);
  return {
    date: dateFmt.format(date),
    time: timeRaw.startsWith('24:') ? `00:${timeRaw.slice(3)}` : timeRaw,
  };
}

// 1. Clean Web URL Reader (strips nav, ads, scripts, footers)
app.post('/api/extract/url', async (req, res) => {
  const { url } = req.body ?? {};
  if (typeof url !== 'string' || !url.trim()) {
    res.status(400).json({ error: 'Please paste a valid documentation or article URL.' });
    return;
  }

  try {
    const { finalUrl, text: html } = await safeFetchText(url, 2 * 1024 * 1024);
    const $ = cheerio.load(html);
    $('script, style, noscript, nav, footer, header, aside, iframe, svg, form, [role="banner"], [role="navigation"], .ads, .sidebar, .cookie-banner').remove();

    const pageTitle = ($('meta[property="og:title"]').attr('content') || $('title').text() || 'Extracted Web Article')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);

    const container = $('article').first().length
      ? $('article').first()
      : $('main').first().length
        ? $('main').first()
        : $('body');

    const blocks: string[] = [];
    container.find('h1, h2, h3, h4, p, li, pre, code, blockquote').each((_i, el) => {
      const tag = el.tagName?.toLowerCase();
      if (tag === 'code' && $(el).parent('pre').length) return;
      const content = $(el).text().replace(/\s+/g, ' ').trim();
      if (content.length < 2) return;
      if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
        blocks.push(`\n## ${content}\n`);
      } else if (tag === 'li') {
        blocks.push(`- ${content}`);
      } else if (tag === 'pre') {
        blocks.push(`\`\`\`\n${content}\n\`\`\``);
      } else {
        blocks.push(content);
      }
    });

    const cleaned = (blocks.join('\n') || container.text().replace(/\s+/g, ' ').trim()).slice(0, 18000);
    const wordCount = cleaned.split(/\s+/).filter(Boolean).length;

    if (cleaned.length < 20) {
      res.status(422).json({ error: 'Could not extract readable text from that page. Try pasting the text directly.' });
      return;
    }

    res.json({ title: pageTitle, text: cleaned, wordCount, url: finalUrl });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to fetch that URL.' });
  }
});

// 2. Grounded StudyFlow AI Note-Taker & Structured Visual Diagram Engine
app.post('/api/studyflow/generate', async (req, res) => {
  const keyError = ensureApiKey();
  if (keyError) {
    res.status(500).json({ error: keyError });
    return;
  }

  const {
    sourceType = 'text',
    mode = 'concept',
    title = '',
    textContent = '',
    imageBase64 = '',
    imageMimeType = 'image/png',
    audioBase64 = '',
    audioMimeType = 'audio/webm',
    pageNumber = 0,
    sanitizePII = true,
  } = req.body ?? {};

  const safeMode = ['concept', 'spec', 'actions'].includes(mode) ? mode : 'concept';
  let workingText = typeof textContent === 'string' ? textContent.trim().slice(0, 18000) : '';

  try {
    // If voice/audio recording was uploaded, transcribe first via Gemini 3.5 Transcribe
    if (typeof audioBase64 === 'string' && audioBase64.length > 32) {
      const normAudioMime = String(audioMimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_AUDIO_MIME_TYPES.has(normAudioMime)) {
        res.status(400).json({ error: `Unsupported audio type: ${normAudioMime}.` });
        return;
      }
      const transInteraction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          { type: 'audio', data: audioBase64, mime_type: normAudioMime },
          { type: 'text', text: 'Transcribe this audio clearly with punctuation. Return only the spoken transcript.' },
        ],
        store: false,
      });
      const transcript = transInteraction.output_text?.trim() || '';
      workingText = workingText ? `${workingText}\n\n${transcript}` : transcript;
    }

    const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 64;
    if (!workingText && !hasImage) {
      res.status(400).json({ error: 'Provide source text, a PDF page, a URL, a photo, or an audio clip first.' });
      return;
    }

    const sanitizedText = sanitizePII && workingText ? sanitizeTextForAI(workingText).sanitized : workingText;

    const modeInstructions =
      safeMode === 'spec'
        ? `Format markdown using EXACTLY these headings:
## Spec Summary (Plain English)
## Key Rules, Inputs/Outputs & Signatures
## Edge Cases & Don't Lose Marks Checklist
## Peer-Review / Oral Defense Questions (2-3 targeted why/what-if Q&As)`
        : safeMode === 'actions'
          ? `Format markdown using EXACTLY these headings:
## Short Summary (2-4 concise sentences)
## Action Items (Markdown table with columns: | Task | Owner | Due Date |)
## Key Decisions & Open Questions
STRICT RULE: If an owner is NOT explicitly named in the text, set Owner to "Unassigned". If a deadline is NOT explicitly stated in the text, set Due Date to "Not specified". Never invent owners or dates.`
          : `Format markdown using EXACTLY these headings:
## The Big Idea (Plain English)
## Key Facts & Definitions (From Your Material)
## Simple Real-World Example (clearly marked as an analogy separate from source facts)
## Quick Self-Check (1-2 active-recall Q&As)`;

    const systemInstruction = `You are StudyFlow Companion, a zero-hallucination study assistant.
STRICT GROUNDING RULES:
- Every fact, definition, formula, rule, owner, and deadline MUST come strictly from the provided source material.
- Never invent facts, numbers, people, or due dates. Separate teaching analogies explicitly from source facts.
- If the source material is sparse or unreadable, state honestly what is missing.
- Keep visual_diagram concise and typo-free so it renders cleanly as a vector SVG flow chart.
- Node IDs must be short slugs (n1, n2, ...). Keep node titles <= 28 chars, subtitles <= 44 chars.
- Zone IDs must be short slugs (z1, z2, ...), up to 3 zones.
- Include 2-6 ordered step_by_step_trace items explaining how concepts flow.
- Include action_items[] strictly extracted from the source (empty array if none exist). Always use "Unassigned" or "Not specified" when missing.
${modeInstructions}`;

    const contentBlocks: Array<Record<string, string>> = [];
    if (hasImage) {
      const allowedImg = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
      const cleanImgMime = String(imageMimeType || 'image/png').toLowerCase().trim();
      contentBlocks.push({
        type: 'image',
        mime_type: allowedImg.includes(cleanImgMime) ? (cleanImgMime === 'image/jpg' ? 'image/jpeg' : cleanImgMime) : 'image/png',
        data: imageBase64,
      });
    }
    contentBlocks.push({
      type: 'text',
      text: `Source Type: ${sourceType}${pageNumber > 0 ? ` (Page ${pageNumber})` : ''}\nUser Title Hint: ${String(title || '').slice(0, 120)}\n\nSource Material:\n${sanitizedText || '(Read all text and diagrams strictly from the attached page/photo image.)'}`,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: contentBlocks as never,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            suggested_tag: { type: 'string' },
            markdown: { type: 'string' },
            visual_diagram: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                zones: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      label: { type: 'string' },
                    },
                    required: ['id', 'label'],
                  },
                },
                nodes: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      zone_id: { type: 'string' },
                      title: { type: 'string' },
                      subtitle: { type: 'string' },
                    },
                    required: ['id', 'zone_id', 'title', 'subtitle'],
                  },
                },
                connections: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      from: { type: 'string' },
                      to: { type: 'string' },
                      label: { type: 'string' },
                    },
                    required: ['from', 'to', 'label'],
                  },
                },
                step_by_step_trace: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      step: { type: 'integer' },
                      node_id: { type: 'string' },
                      explanation: { type: 'string' },
                    },
                    required: ['step', 'node_id', 'explanation'],
                  },
                },
              },
              required: ['title', 'zones', 'nodes', 'connections', 'step_by_step_trace'],
            },
            action_items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  task: { type: 'string' },
                  owner: { type: 'string' },
                  due_date: { type: 'string' },
                },
                required: ['task', 'owner', 'due_date'],
              },
            },
          },
          required: ['title', 'suggested_tag', 'markdown', 'visual_diagram', 'action_items'],
        },
      },
    });

    const outputText = interaction.output_text?.trim();
    if (!outputText) {
      res.status(502).json({ error: 'Gemini returned an empty study note response.' });
      return;
    }

    const parsed = JSON.parse(outputText);
    const vd = parsed.visual_diagram || {};
    res.json({
      title: String(parsed.title || title || 'Study Note').slice(0, 200),
      suggestedTag: String(parsed.suggested_tag || '#ExamPrep').slice(0, 60),
      markdown: String(parsed.markdown || '').slice(0, 25000),
      transcript: sourceType === 'voice' ? workingText : undefined,
      visualDiagram: {
        title: String(vd.title || 'Concept Flow').slice(0, 160),
        zones: Array.isArray(vd.zones) ? vd.zones.slice(0, 8) : [],
        nodes: Array.isArray(vd.nodes) ? vd.nodes.slice(0, 18) : [],
        connections: Array.isArray(vd.connections) ? vd.connections.slice(0, 24) : [],
        step_by_step_trace: Array.isArray(vd.step_by_step_trace) ? vd.step_by_step_trace.slice(0, 16) : [],
      },
      actionItems: Array.isArray(parsed.action_items)
        ? parsed.action_items.slice(0, 15).map((a: Record<string, unknown>) => ({
            task: String(a.task || '').trim().slice(0, 240),
            owner: String(a.owner || 'Unassigned').trim().slice(0, 100) || 'Unassigned',
            dueDate: String(a.due_date || 'Not specified').trim().slice(0, 60) || 'Not specified',
          })).filter((a: { task: string }) => a.task.length > 0)
        : [],
    });
  } catch (err) {
    const { status, message } = getGeminiErrorStatusAndMessage(err);
    res.status(status).json({ error: message });
  }
});

// 2b. StudyFlow Smart Study Engine — Calm, Day-by-Day Bite-Sized Plan + GPS Reminders
function getSastDateISO(offsetDays = 0): string {
  const now = new Date();
  now.setDate(now.getDate() + offsetDays);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function normalizeHHMM(value: unknown, fallback = '18:00'): string {
  const str = String(value ?? '').trim();
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(str);
  if (!match) return fallback;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

function addMinutesToHHMM(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.max(0, Math.min(23 * 60 + 59, (h || 0) * 60 + (m || 0) + mins));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

app.post('/api/studyflow/study-plan', async (req, res) => {
  const keyError = ensureApiKey();
  if (keyError) {
    res.status(500).json({ error: keyError });
    return;
  }

  const {
    sourceType = 'text',
    title = '',
    textContent = '',
    imageBase64 = '',
    imageMimeType = 'image/png',
    audioBase64 = '',
    audioMimeType = 'audio/webm',
    pageNumber = 0,
    deadline = '',
    studyWindow = '',
    maxBlockMins = 35,
    dailyCapHours = 2,
    knownTopics = '',
    sanitizePII = true,
  } = req.body ?? {};

  const todayISO = getSastDateISO(0);
  const defaultDeadline = getSastDateISO(7);
  const safeDeadline =
    typeof deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(deadline.trim())
      ? deadline.trim()
      : defaultDeadline;
  const safeWindow =
    typeof studyWindow === 'string' && studyWindow.trim().length >= 5
      ? studyWindow.trim().slice(0, 40)
      : '18:00 - 20:00';
  const safeMaxBlockMins = Math.max(15, Math.min(60, Math.round(Number(maxBlockMins) || 35)));
  const safeDailyCapHours = Math.max(0.5, Math.min(8, Number(dailyCapHours) || 2));
  const safeKnownTopics =
    typeof knownTopics === 'string' && knownTopics.trim().length > 0
      ? knownTopics.trim().slice(0, 400)
      : 'None';

  let workingText = typeof textContent === 'string' ? textContent.trim().slice(0, 20000) : '';

  try {
    if (typeof audioBase64 === 'string' && audioBase64.length > 32) {
      const normAudioMime = String(audioMimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_AUDIO_MIME_TYPES.has(normAudioMime)) {
        res.status(400).json({ error: `Unsupported audio type: ${normAudioMime}.` });
        return;
      }
      const transInteraction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          { type: 'audio', data: audioBase64, mime_type: normAudioMime },
          { type: 'text', text: 'Transcribe this audio clearly with punctuation. Return only the spoken transcript.' },
        ],
        store: false,
      });
      const transcript = transInteraction.output_text?.trim() || '';
      workingText = workingText ? `${workingText}\n\n${transcript}` : transcript;
    }

    const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 64;
    if (!workingText && !hasImage) {
      res.status(400).json({ error: 'Provide a PDF page, URL text, photo, voice memo, or pasted notes/code first.' });
      return;
    }

    const sanitizedText = sanitizePII && workingText ? sanitizeTextForAI(workingText).sanitized : workingText;

    const systemInstruction = `Act as the StudyFlow Smart Study Engine. Analyze the provided PDF, URL, or pasted code/notes and generate a calm, structured, day-by-day study plan.

Today's Date (SAST): ${todayISO}
Target Deadline: ${safeDeadline}
Preferred Study Window: ${safeWindow}
Max Block Length (Minutes): ${safeMaxBlockMins}
Daily Study Cap (Hours): ${safeDailyCapHours}
Already Mastered Topics (Light Review Only): ${safeKnownTopics}

CORE RULES (STRICT GUARDRAILS):
1. Bite-Sized Breakdown (Zero Burnout):
   - Extract only high-value concepts, tricky sections, and hands-on practice tasks from the source material.
   - Break large topics into short, focused blocks (15 to ${safeMaxBlockMins} minutes max). Never schedule marathon cram sessions.
   - Attach an exact source anchor (page number, section title, or URL/code line) to every task.
   - Topics listed under Already Mastered Topics must only get light optional review (FLEX).
2. Editable Time & Priority Tagging:
   - Estimate realistic minutes per task and always set is_editable: true.
   - Assign a clear priority level: "HIGH" (core exam/project requirement) or "FLEX" (optional review that can safely shift if delayed).
   - Keep tasks inside the preferred study window (${safeWindow}) and never exceed ${safeDailyCapHours} hours on any single day.
3. Smart "GPS" Reminder Payload:
   - For every scheduled task, generate a calm, actionable reminder triggered 5 minutes before start_time (trigger_mins_before: 5).
   - The reminder message must state: the task name, duration, exact end time, and direct source anchor.
   - Example: "Up next at 18:00 (30m): Short actionable task title. Ends at 18:30. Open PDF Page 14 to begin."
4. Guilt-Free Recalibration:
   - Leave 15-20% open buffer space before the deadline (${safeDeadline}). Never generate overdue warnings, guilt, or negative language.
   - If total material exceeds the daily cap before the deadline, prioritize HIGH tasks and flag FLEX tasks as optional.
5. Output Rules:
   - Return ONLY valid JSON matching the schema — no markdown fences or extra text.
   - summary must be exactly 2 calm plain-English sentences summarizing the source material.
   - Schedule dates must be YYYY-MM-DD between ${todayISO} and ${safeDeadline}.`;

    const contentBlocks: Array<Record<string, string>> = [];
    if (hasImage) {
      const allowedImg = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
      const cleanImgMime = String(imageMimeType || 'image/png').toLowerCase().trim();
      contentBlocks.push({
        type: 'image',
        mime_type: allowedImg.includes(cleanImgMime) ? (cleanImgMime === 'image/jpg' ? 'image/jpeg' : cleanImgMime) : 'image/png',
        data: imageBase64,
      });
    }
    contentBlocks.push({
      type: 'text',
      text: `Source Type: ${sourceType}${pageNumber > 0 ? ` (Page ${pageNumber})` : ''}\nTitle Hint: ${String(title || '').slice(0, 120)}\n\nSource Material:\n${sanitizedText || '(Read all sections strictly from the attached page/photo image.)'}`,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: contentBlocks as never,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            schedule: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  date: { type: 'string' },
                  tasks: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        title: { type: 'string' },
                        priority: { type: 'string', enum: ['HIGH', 'FLEX'] },
                        start_time: { type: 'string' },
                        end_time: { type: 'string' },
                        duration_mins: { type: 'integer' },
                        is_editable: { type: 'boolean' },
                        source_anchor: { type: 'string' },
                        reminder: {
                          type: 'object',
                          properties: {
                            trigger_mins_before: { type: 'integer' },
                            message: { type: 'string' },
                          },
                          required: ['trigger_mins_before', 'message'],
                        },
                      },
                      required: [
                        'id',
                        'title',
                        'priority',
                        'start_time',
                        'end_time',
                        'duration_mins',
                        'is_editable',
                        'source_anchor',
                        'reminder',
                      ],
                    },
                  },
                },
                required: ['date', 'tasks'],
              },
            },
          },
          required: ['summary', 'schedule'],
        },
      },
    });

    const outputText = interaction.output_text?.trim();
    if (!outputText) {
      res.status(502).json({ error: 'Gemini returned an empty study plan response.' });
      return;
    }

    const parsed = JSON.parse(outputText);
    const windowStartMatch = /^([01]?\d|2[0-3]):([0-5]\d)/.exec(safeWindow);
    const fallbackStart = windowStartMatch ? `${windowStartMatch[1].padStart(2, '0')}:${windowStartMatch[2]}` : '18:00';

    let counter = 1;
    const normalizedSchedule = (Array.isArray(parsed.schedule) ? parsed.schedule : [])
      .slice(0, 31)
      .map((day: Record<string, unknown>, dayIdx: number) => {
        const dayDate =
          typeof day.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day.date)
            ? day.date
            : getSastDateISO(dayIdx);
        let cursor = fallbackStart;
        const tasks = (Array.isArray(day.tasks) ? day.tasks : [])
          .slice(0, 12)
          .map((t: Record<string, unknown>) => {
            const taskTitle = String(t.title || 'Focused study session').trim().slice(0, 120);
            const priority = String(t.priority || 'HIGH').toUpperCase() === 'FLEX' ? 'FLEX' : 'HIGH';
            const duration = Math.max(15, Math.min(safeMaxBlockMins, Math.round(Number(t.duration_mins) || 25)));
            const start = normalizeHHMM(t.start_time, cursor);
            const computedEnd = addMinutesToHHMM(start, duration);
            const end = t.end_time ? normalizeHHMM(t.end_time, computedEnd) : computedEnd;
            const anchor = String(t.source_anchor || (pageNumber > 0 ? `PDF Page ${pageNumber}` : 'Source Material'))
              .trim()
              .slice(0, 140);
            const remObj = (t.reminder ?? {}) as Record<string, unknown>;
            const rawMsg = typeof remObj.message === 'string' ? remObj.message.trim() : '';
            const reminderMsg =
              rawMsg.length >= 12
                ? rawMsg.slice(0, 280)
                : `Up next at ${start} (${duration}m): ${taskTitle}. Ends at ${end}. Open ${anchor} to begin.`;
            cursor = end;
            return {
              id: `task_${counter++}`,
              title: taskTitle,
              priority,
              start_time: start,
              end_time: end,
              duration_mins: duration,
              is_editable: true,
              source_anchor: anchor,
              reminder: {
                trigger_mins_before: 5,
                message: reminderMsg,
              },
            };
          });
        return { date: dayDate, tasks };
      })
      .filter((d: { tasks: unknown[] }) => d.tasks.length > 0);

    res.json({
      summary: String(parsed.summary || '').trim().slice(0, 600),
      schedule: normalizedSchedule,
      inputs: {
        deadline: safeDeadline,
        study_window: safeWindow,
        max_block_mins: safeMaxBlockMins,
        daily_cap_hours: safeDailyCapHours,
        known_topics: safeKnownTopics,
      },
    });
  } catch (err) {
    const { status, message } = getGeminiErrorStatusAndMessage(err);
    res.status(status).json({ error: message });
  }
});

// 3. Read-Only External Calendar (.ics) Sync — never logs or returns raw secret URL
app.post('/api/calendar/sync', async (req, res) => {
  const { icsUrl, icsContent, startDate, endDate, timezone = 'Africa/Johannesburg' } = req.body ?? {};
  const safeStart = typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : new Date().toISOString().slice(0, 10);
  const safeEnd = typeof endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : safeStart;

  let safeTz = 'Africa/Johannesburg';
  try {
    Intl.DateTimeFormat(undefined, { timeZone: String(timezone) });
    safeTz = String(timezone);
  } catch {
    safeTz = 'Africa/Johannesburg';
  }

  let rawIcs = '';
  try {
    if (typeof icsContent === 'string' && icsContent.trim().length > 0) {
      if (Buffer.byteLength(icsContent, 'utf8') > 4 * 1024 * 1024) {
        res.status(400).json({ error: 'Uploaded .ics file exceeds 4MB limit.' });
        return;
      }
      rawIcs = icsContent;
    } else if (typeof icsUrl === 'string' && icsUrl.trim().length > 0) {
      const fetched = await safeFetchText(icsUrl.trim(), 4 * 1024 * 1024);
      rawIcs = fetched.text;
    } else {
      res.status(400).json({ error: 'Provide a private .ics URL or upload an .ics file.' });
      return;
    }

    if (!rawIcs.includes('BEGIN:VCALENDAR')) {
      res.status(422).json({ error: 'That source did not return a valid iCalendar (.ics) feed.' });
      return;
    }

    const parsed = ical.sync.parseICS(rawIcs);
    const rangeStart = new Date(`${safeStart}T00:00:00Z`);
    const rangeEnd = new Date(`${safeEnd}T23:59:59Z`);
    // Widen query slightly to catch timezone boundary crossovers safely
    const queryStart = new Date(rangeStart.getTime() - 24 * 3600 * 1000);
    const queryEnd = new Date(rangeEnd.getTime() + 24 * 3600 * 1000);

    const allDayEvents: Array<{
      id: string;
      title: string;
      date: string;
      location: string;
      readOnly: true;
    }> = [];

    const timedEvents: Array<{
      id: string;
      title: string;
      date: string;
      startTime: string;
      endTime: string;
      location: string;
      readOnly: true;
    }> = [];

    const seenAllDay = new Set<string>();
    const seenTimed = new Set<string>();

    const formatDateOnly = (dt: Date): string => {
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    for (const key of Object.keys(parsed)) {
      const item = parsed[key];
      if (!item || item.type !== 'VEVENT') continue;

      const summary = String(item.summary || 'Busy Event').slice(0, 140);
      const location = String(item.location || '').slice(0, 140);
      const startDt = item.start instanceof Date ? item.start : null;
      const isAllDay = item.datetype === 'date';
      const endDt =
        item.end instanceof Date
          ? item.end
          : startDt
            ? new Date(startDt.getTime() + (isAllDay ? 24 * 3600 * 1000 : 3600 * 1000))
            : null;
      if (!startDt || !endDt) continue;

      const durationMs = Math.max(isAllDay ? 24 * 3600 * 1000 : 15 * 60 * 1000, endDt.getTime() - startDt.getTime());

      const pushOccurrence = (occStart: Date, suffix: string, customEnd?: Date) => {
        const occEnd = customEnd ?? new Date(occStart.getTime() + durationMs);
        if (isAllDay) {
          // Expand multi-day all-day events cleanly across every covered day [start, end)
          const totalDays = Math.min(31, Math.max(1, Math.round((occEnd.getTime() - occStart.getTime()) / (24 * 3600 * 1000))));
          for (let dayOffset = 0; dayOffset < totalDays; dayOffset += 1) {
            const cur = new Date(occStart.getTime() + dayOffset * 24 * 3600 * 1000);
            const dStr = formatDateOnly(cur);
            if (dStr >= safeStart && dStr <= safeEnd) {
              const id = `${item.uid || key}_${dStr}`;
              if (!seenAllDay.has(id)) {
                seenAllDay.add(id);
                allDayEvents.push({
                  id,
                  title: summary,
                  date: dStr,
                  location,
                  readOnly: true,
                });
              }
            }
          }
          return;
        }
        const s = formatInTz(occStart, safeTz);
        const e = formatInTz(occEnd, safeTz);
        if (s.date >= safeStart && s.date <= safeEnd) {
          const id = `${item.uid || key}_${suffix}`;
          if (!seenTimed.has(id)) {
            seenTimed.add(id);
            timedEvents.push({
              id,
              title: summary,
              date: s.date,
              startTime: s.time,
              endTime: e.date === s.date ? e.time : '23:59',
              location,
              readOnly: true,
            });
          }
        }
      };

      if (item.rrule) {
        const dates = item.rrule.between(queryStart, queryEnd, true).slice(0, 90);
        for (const d of dates) {
          const utcKey = d.toISOString().slice(0, 10);
          const tzKey = isAllDay ? formatDateOnly(d) : formatInTz(d, safeTz).date;
          if (item.exdate && (item.exdate[utcKey] || item.exdate[tzKey])) continue;
          const override = item.recurrences?.[utcKey] || item.recurrences?.[tzKey];
          if (override && override.start instanceof Date) {
            pushOccurrence(override.start, tzKey, override.end instanceof Date ? override.end : undefined);
          } else {
            pushOccurrence(d, tzKey);
          }
        }
      } else {
        const suffix = isAllDay ? formatDateOnly(startDt) : formatInTz(startDt, safeTz).date;
        pushOccurrence(startDt, suffix, endDt);
      }
    }

    allDayEvents.sort((a, b) => (a.date === b.date ? a.title.localeCompare(b.title) : a.date.localeCompare(b.date)));
    timedEvents.sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)));

    res.json({
      timezone: safeTz,
      rangeStart: safeStart,
      rangeEnd: safeEnd,
      allDayEvents,
      timedEvents,
    });
  } catch (err) {
    // Do NOT include raw icsUrl in error response
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to sync calendar feed.' });
  }
});

async function start() {
  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
