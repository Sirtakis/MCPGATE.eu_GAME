import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { LiveServerMessage, Modality } from '@google/genai';
import {
  LIVE_VOICE_MODEL,
  getPersonaById,
  isValidChatModel,
  isValidLiveVoice,
  isValidVideoAspectRatio,
  isValidVideoDuration,
  isValidVideoResolution,
  sanitizeChatHistory,
  validateImageUpload,
  validateVideoPrompt,
} from './src/engine/aiStudioConfig.ts';
import {
  buildHelpSystemInstruction,
  sanitizeHelpContext,
} from './src/engine/helpAssistant.ts';
import {
  animateImageToVideo,
  createGeminiClient,
  formatGeminiError,
  generateVideoFromText,
  getGeminiApiKey,
  runMentorChat,
  streamMentorChat,
} from './src/server/gemini.ts';
import { ArenaMultiplayerServer } from './src/server/arenaServer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  const arenaServer = new ArenaMultiplayerServer();

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'gateway-academy' });
  });

  // Public multiplayer rooms snapshot
  app.get('/api/arena/rooms', (_req, res) => {
    res.json({ rooms: arenaServer.getPublicRooms() });
  });

  // Multi-turn Gemini Mentor Chatbot endpoint
  app.post('/api/chat', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const persona = getPersonaById(typeof body.personaId === 'string' ? body.personaId : undefined);
      const requestedModel = typeof body.model === 'string' ? body.model : persona.model;
      const model = isValidChatModel(requestedModel) ? requestedModel : persona.model;
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }

      const history = sanitizeChatHistory(body.history);
      const langNote =
        body.lang === 'de'
          ? ' Respond in German unless the user writes in English.'
          : ' Respond in English unless the user writes in German.';

      const result = await runMentorChat({
        model,
        systemInstruction: `${persona.systemInstruction}${langNote}`,
        history,
        message: message.slice(0, 8000),
      });

      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Streaming SSE AI Help floating chatbot endpoint (gemini-4-hydrogen default)
  app.post('/api/chat/stream', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    const requestedModel = typeof body.model === 'string' ? body.model : 'gemini-4-hydrogen';
    const model = isValidChatModel(requestedModel) ? requestedModel : 'gemini-4-hydrogen';
    const history = sanitizeChatHistory(body.history);
    const lang = body.lang === 'de' ? 'de' : 'en';
    const helpContext = sanitizeHelpContext(body.context);
    const systemInstruction = buildHelpSystemInstruction(helpContext, lang);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      let emitted = 0;
      for await (const textChunk of streamMentorChat({
        model,
        systemInstruction,
        history,
        message: message.slice(0, 4000),
      })) {
        if (clientClosed) break;
        emitted += textChunk.length;
        writeEvent({ chunk: textChunk });
      }
      if (!clientClosed) {
        if (emitted === 0) {
          writeEvent({ error: 'The model returned an empty response. Please try again.' });
        } else {
          writeEvent({ done: true, model });
        }
      }
    } catch (err) {
      const formatted = formatGeminiError(err);
      writeEvent({ error: formatted.message });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Text-to-Video endpoint via gemini-omni-1.2-flash Interactions API
  app.post('/api/video/generate', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const promptCheck = validateVideoPrompt(body.prompt);
      if (!promptCheck.ok) {
        res.status(400).json({ error: promptCheck.error });
        return;
      }
      const aspectRatio =
        typeof body.aspectRatio === 'string' && isValidVideoAspectRatio(body.aspectRatio)
          ? body.aspectRatio
          : '16:9';
      const duration =
        typeof body.duration === 'string' && isValidVideoDuration(body.duration)
          ? body.duration
          : '8s';
      const resolution =
        typeof body.resolution === 'string' && isValidVideoResolution(body.resolution)
          ? body.resolution
          : '720p';

      const output = await generateVideoFromText({
        prompt: promptCheck.text,
        aspectRatio,
        duration,
        resolution,
      });

      res.json(output);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Image-to-Video (Animate Image) endpoint via gemini-omni-1.2-flash Interactions API
  app.post('/api/video/animate', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const imgCheck = validateImageUpload(body.mimeType, body.imageBase64);
      if (!imgCheck.ok) {
        res.status(400).json({ error: imgCheck.error });
        return;
      }
      const promptCheck = validateVideoPrompt(body.prompt);
      if (!promptCheck.ok) {
        res.status(400).json({ error: promptCheck.error });
        return;
      }
      const aspectRatio =
        typeof body.aspectRatio === 'string' && isValidVideoAspectRatio(body.aspectRatio)
          ? body.aspectRatio
          : '16:9';

      const output = await animateImageToVideo({
        imageBase64: imgCheck.data,
        mimeType: imgCheck.mimeType,
        prompt: promptCheck.text,
        aspectRatio,
      });

      res.json(output);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Server-side proxy for remote Gemini Files/Video URI downloads (never exposes API key to client)
  app.get('/api/video/proxy', async (req, res) => {
    try {
      const uri = typeof req.query.uri === 'string' ? req.query.uri : '';
      if (!uri || !/^https:\/\/[a-z0-9.-]*googleapis\.com\//i.test(uri)) {
        res.status(400).json({ error: 'Invalid video URI.' });
        return;
      }
      const apiKey = getGeminiApiKey();
      const upstream = await fetch(uri, {
        headers: { 'x-goog-api-key': apiKey },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `Failed to fetch video (${upstream.status}).` });
        return;
      }
      const contentType = upstream.headers.get('content-type') || 'video/mp4';
      res.setHeader('Content-Type', contentType);
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.send(buf);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Mount Vite middleware in dev, or serve built static files in prod
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);

  // WebSocket bridge for Gemini Live API (gemini-3.8-live) on /live
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (url.pathname === '/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (url.pathname === '/arena') {
      arenaServer.wss.handleUpgrade(request, socket, head, (ws) => {
        arenaServer.wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, request: http.IncomingMessage) => {
    const url = new URL(request.url ?? '/live', `http://${request.headers.host ?? 'localhost'}`);
    const requestedVoice = url.searchParams.get('voice') ?? 'Zephyr';
    const voiceName = isValidLiveVoice(requestedVoice) ? requestedVoice : 'Zephyr';
    const lang = url.searchParams.get('lang') === 'de' ? 'de' : 'en';

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    let closed = false;
    type LiveSession = Awaited<ReturnType<ReturnType<typeof createGeminiClient>['live']['connect']>>;
    let sessionPromise: Promise<LiveSession> | null = null;

    try {
      const ai = createGeminiClient();
      const systemInstruction =
        lang === 'de'
          ? 'Du bist Mara Lindner, IT-Leitung und Sicherheits-Mentor bei Acme GmbH in der Gateway Academy. Sprich klar, freundlich und prägnant auf Deutsch (oder wechsle auf Englisch, wenn der Nutzer Englisch spricht). Hilf bei Fragen rund um das MCP Security & Audit Gateway, Policies, PII-Maskierung, Vier-Augen-Freigaben und JSON-RPC-Clients.'
          : 'You are Mara Lindner, Head of IT and Security Mentor at Acme GmbH inside Gateway Academy. Speak clearly, calmly, and concisely in English (or switch to German if the user speaks German). Help with questions about the MCP Security & Audit Gateway, policies, PII masking, four-eyes approvals, and JSON-RPC clients.';

      sessionPromise = ai.live.connect({
        model: LIVE_VOICE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            safeSend({ type: 'ready', model: LIVE_VOICE_MODEL, voice: voiceName });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({ type: 'audio', audio: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              safeSend({ type: 'interrupted', interrupted: true });
            }
            if (content?.turnComplete) {
              safeSend({ type: 'turnComplete' });
            }
          },
          onerror: (err: unknown) => {
            const formatted = formatGeminiError(err);
            safeSend({ type: 'error', error: formatted.message });
          },
          onclose: () => {
            safeSend({ type: 'closed' });
          },
        },
      });

      await sessionPromise;
    } catch (err) {
      const formatted = formatGeminiError(err);
      safeSend({ type: 'error', error: formatted.message });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (closed || !sessionPromise) return;
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string; text?: string };
        sessionPromise
          .then((session) => {
            if (closed) return;
            if (typeof msg.audio === 'string' && msg.audio.length > 0) {
              session.sendRealtimeInput({
                audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
              });
            } else if (typeof msg.text === 'string' && msg.text.trim().length > 0) {
              session.sendRealtimeInput({ text: msg.text.trim() });
            }
          })
          .catch((err) => {
            const formatted = formatGeminiError(err);
            safeSend({ type: 'error', error: formatted.message });
          });
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      sessionPromise
        ?.then((session) => {
          try {
            session.close();
          } catch {
            // Session already closed
          }
        })
        .catch(() => {});
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Gateway Academy full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
