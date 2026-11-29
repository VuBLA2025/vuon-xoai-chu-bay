import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT) || 3000;

let WebSocketServer = null;
let MsEdgeTTS = null;
let OUTPUT_FORMAT = null;
let TikTokLiveConnection = null;
let WebcastEvent = null;

try {
  ({ WebSocketServer } = await import('ws'));
} catch {
  console.warn('[warn] ws chua duoc cai, chi chay che do demo offline');
}

try {
  ({ MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts'));
} catch {
  console.warn('[warn] msedge-tts chua duoc cai, trinh duyet se dung speechSynthesis');
}

try {
  ({ TikTokLiveConnection, WebcastEvent } = await import('tiktok-live-connector'));
} catch {
  console.warn('[warn] tiktok-live-connector chua duoc cai');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg'
};

const ALLOWED_VOICES = new Set(['google-vi', 'vi-VN-HoaiMyNeural', 'vi-VN-NamMinhNeural']);
const ttsCache = new Map();
const MAX_TTS_CACHE = 80;

let wss = null;
let tiktokConn = null;
const tiktokState = {
  connected: false,
  connecting: false,
  username: '',
  roomId: '',
  lastError: ''
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req, limitBytes = 16384) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > limitBytes) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function broadcastWs(event, data) {
  if (!wss) return;
  const payload = JSON.stringify({ event, data });
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(payload);
    }
  }
}

function sanitizeTtsText(str) {
  return String(str)
    .replace(/[!]+/g, '.')
    .replace(/[^\p{L}\p{N}\s,.\-?:]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeXml(str) {
  return sanitizeTtsText(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function synthesizeGoogleVi(text) {
  const clean = sanitizeTtsText(text).slice(0, 180);
  if (!clean) throw new Error('Empty TTS text');

  for (const client of ['gtx', 'tw-ob']) {
    const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=${client}&tl=vi&q=${encodeURIComponent(clean)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Referer': 'https://translate.google.com/'
        },
        signal: controller.signal
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 200) return buf;
    } catch {
      // Try next client parameter
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Google VI TTS unavailable');
}

async function synthesizeOnce(text, voice) {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 4500, synthesisTimeoutMs: 6500 });
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(text), { rate: '+10%' });

    const buffer = await new Promise((resolve, reject) => {
      const chunks = [];
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        audioStream.destroy();
        reject(new Error('TTS timeout'));
      }, 5000);

      audioStream.on('data', (chunk) => chunks.push(chunk));
      audioStream.on('end', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(Buffer.concat(chunks));
      });
      audioStream.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
    });

    if (!buffer || buffer.length === 0) {
      throw new Error('Empty audio stream');
    }
    return buffer;
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore cleanup error
    }
  }
}

async function synthesizeTtsBuffer(text, voice) {
  const key = `${voice}:${text}`;
  if (ttsCache.has(key)) {
    const cached = ttsCache.get(key);
    ttsCache.delete(key);
    ttsCache.set(key, cached);
    return cached;
  }

  let buffer;
  if (voice === 'google-vi' || !MsEdgeTTS || !OUTPUT_FORMAT) {
    buffer = await synthesizeGoogleVi(text);
  } else {
    try {
      buffer = await synthesizeOnce(text, voice);
    } catch {
      // Reliable authentic Vietnamese fallback instead of returning 503
      buffer = await synthesizeGoogleVi(text);
    }
  }

  if (ttsCache.size >= MAX_TTS_CACHE) {
    const firstKey = ttsCache.keys().next().value;
    ttsCache.delete(firstKey);
  }
  ttsCache.set(key, buffer);
  return buffer;
}

async function disconnectTikTok() {
  if (tiktokConn) {
    try {
      await tiktokConn.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    tiktokConn = null;
  }
  tiktokState.connected = false;
  tiktokState.connecting = false;
  tiktokState.roomId = '';
  broadcastWs('system', { ...tiktokState });
}

async function connectTikTok(rawUsername) {
  if (!TikTokLiveConnection || !WebcastEvent) {
    throw new Error('Thieu thu vien tiktok-live-connector tren server');
  }
  const cleanUser = String(rawUsername || '').replace(/^@+/, '').trim();
  if (!cleanUser) {
    throw new Error('Vui long nhap @username kenh dang LIVE');
  }

  await disconnectTikTok();
  tiktokState.connecting = true;
  tiktokState.username = cleanUser;
  tiktokState.lastError = '';
  broadcastWs('system', { ...tiktokState });

  const conn = new TikTokLiveConnection(cleanUser, {
    processInitialData: false,
    enableExtendedGiftInfo: true
  });
  tiktokConn = conn;

  const forward = (evtName) => (data) => broadcastWs(evtName, data);
  conn.on(WebcastEvent.CHAT, forward('chat'));
  conn.on(WebcastEvent.LIKE, forward('like'));
  conn.on(WebcastEvent.GIFT, forward('gift'));
  conn.on(WebcastEvent.FOLLOW, forward('follow'));
  conn.on(WebcastEvent.SHARE, forward('share'));
  conn.on(WebcastEvent.MEMBER, forward('member'));
  conn.on(WebcastEvent.STREAM_END, () => {
    tiktokState.connected = false;
    tiktokState.lastError = 'Phien LIVE da ket thuc';
    broadcastWs('system', { ...tiktokState });
  });

  try {
    const state = await conn.connect();
    tiktokState.connected = true;
    tiktokState.connecting = false;
    tiktokState.roomId = String(state?.roomId || '');
    tiktokState.lastError = '';
    broadcastWs('system', { ...tiktokState });
    return { ...tiktokState };
  } catch (err) {
    tiktokState.connected = false;
    tiktokState.connecting = false;
    tiktokState.lastError = err?.message || 'Khong the ket noi phong LIVE nay';
    broadcastWs('system', { ...tiktokState });
    throw new Error(tiktokState.lastError);
  }
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      uptime: Math.round(process.uptime()),
      tiktokConnected: tiktokState.connected,
      tiktokUser: tiktokState.username,
      clients: wss ? wss.clients.size : 0,
      ttsAvailable: Boolean(MsEdgeTTS)
    });
  }

  if (req.method === 'GET' && pathname === '/api/tts') {
    const rawText = (reqUrl.searchParams.get('text') || '').replace(/[\r\n\t]+/g, ' ').trim();
    const text = rawText.slice(0, 180);
    const reqVoice = reqUrl.searchParams.get('voice') || 'google-vi';
    const voice = ALLOWED_VOICES.has(reqVoice) ? reqVoice : 'google-vi';

    if (!text) {
      return sendJson(res, 400, { error: 'Missing text' });
    }
    try {
      const audioBuf = await synthesizeTtsBuffer(text, voice);
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Content-Length': audioBuf.length,
        'Cache-Control': 'public, max-age=3600'
      });
      res.end(audioBuf);
    } catch (err) {
      sendJson(res, 503, { error: err?.message || 'TTS unavailable' });
    }
    return;
  }

  if (req.method === 'GET' && pathname === '/api/tiktok/status') {
    return sendJson(res, 200, { ...tiktokState });
  }

  if (req.method === 'POST' && pathname === '/api/tiktok/connect') {
    try {
      const body = await readJsonBody(req);
      const status = await connectTikTok(body.username);
      return sendJson(res, 200, status);
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Connect failed', ...tiktokState });
    }
  }

  if (req.method === 'POST' && pathname === '/api/tiktok/disconnect') {
    await disconnectTikTok();
    return sendJson(res, 200, { ...tiktokState });
  }

  // Static files
  const relPath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const fullPath = path.resolve(__dirname, relPath);
  const safePrefix = __dirname.endsWith(path.sep) ? __dirname : __dirname + path.sep;

  if (fullPath !== __dirname && !fullPath.startsWith(safePrefix)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  // Never serve server source or deploy configs statically
  const baseName = path.basename(fullPath);
  if (
    relPath.startsWith('deploy') ||
    baseName === 'server.mjs' ||
    baseName === 'package.json' ||
    baseName === 'package-lock.json' ||
    baseName.startsWith('Dockerfile') ||
    baseName.startsWith('docker-compose')
  ) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) throw new Error('Not a file');
    const data = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache, must-revalidate'
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }
});

if (WebSocketServer) {
  wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const { pathname } = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
      ws.send(JSON.stringify({ event: 'system', data: { ...tiktokState } }));
    });
  });
}

server.listen(PORT, HOST, () => {
  console.log(`Vuon Xoai Chu Bay running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`OBS Clean Mode URL:          http://localhost:${PORT}/?obs=1`);
});
