import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ROOM_TTL_MS = 30 * 60 * 1000;
const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

type PeerRole = 'host' | 'client';

interface QueuedSignal {
  type: string;
  payload: unknown;
  from: PeerRole;
  timestamp: number;
}

interface RoomState {
  code: string;
  hostToken: string;
  clientToken: string | null;
  hostLabel: string;
  gameTitle: string;
  appId: number | null;
  createdAt: number;
  lastActivityAt: number;
  hostListeners: Set<Response>;
  clientListeners: Set<Response>;
  queuedForHost: QueuedSignal[];
  queuedForClient: QueuedSignal[];
}

const rooms = new Map<string, RoomState>();

function generatePairingCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    const idx = crypto.randomInt(0, PAIRING_ALPHABET.length);
    code += PAIRING_ALPHABET[idx];
  }
  return rooms.has(code) ? generatePairingCode() : code;
}

function generateToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function writeSseEvent(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function dispatchToPeer(room: RoomState, target: PeerRole, event: string, data: QueuedSignal): void {
  const listeners = target === 'host' ? room.hostListeners : room.clientListeners;
  if (listeners.size > 0) {
    for (const res of listeners) {
      writeSseEvent(res, event, data);
    }
    return;
  }
  const queue = target === 'host' ? room.queuedForHost : room.queuedForClient;
  if (queue.length < 50) {
    queue.push(data);
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivityAt > ROOM_TTL_MS) {
      for (const res of room.hostListeners) res.end();
      for (const res of room.clientListeners) res.end();
      rooms.delete(code);
    }
  }
}, 60_000).unref();

function parseSteamIdentifier(raw: string): { kind: 'steamid64' | 'vanity'; value: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d{17}$/.test(trimmed)) {
    return { kind: 'steamid64', value: trimmed };
  }

  if (/^[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) {
    return { kind: 'vanity', value: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.hostname !== 'steamcommunity.com' && parsed.hostname !== 'www.steamcommunity.com') {
      return null;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts[0] === 'profiles' && parts[1] && /^\d{17}$/.test(parts[1])) {
      return { kind: 'steamid64', value: parts[1] };
    }
    if (parts[0] === 'id' && parts[1] && /^[a-zA-Z0-9_-]{2,64}$/.test(parts[1])) {
      return { kind: 'vanity', value: parts[1] };
    }
  } catch {
    return null;
  }

  return null;
}

function decodeXmlEntities(text: string): string {
  return text
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'");
}

function extractXmlTag(block: string, tag: string): string {
  const cdataRegex = new RegExp(`<${tag}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${tag}>`, 'i');
  const cdataMatch = block.match(cdataRegex);
  if (cdataMatch) return cdataMatch[1].trim();

  const plainRegex = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i');
  const plainMatch = block.match(plainRegex);
  return plainMatch ? decodeXmlEntities(plainMatch[1].trim()) : '';
}

function parsePublicGamesXml(xml: string): {
  profileName: string;
  steamId: string;
  games: Array<{ appId: number; name: string; playtimeMinutes: number; headerImage: string }>;
} {
  const profileName = extractXmlTag(xml, 'steamID');
  const steamId = extractXmlTag(xml, 'steamID64');
  const games: Array<{ appId: number; name: string; playtimeMinutes: number; headerImage: string }> = [];

  const gameBlocks = xml.match(/<game>[\s\S]*?<\/game>/gi) ?? [];
  for (const block of gameBlocks) {
    const appIdRaw = extractXmlTag(block, 'appID');
    const name = extractXmlTag(block, 'name');
    const hoursOnRecord = extractXmlTag(block, 'hoursOnRecord');
    const appId = Number.parseInt(appIdRaw, 10);
    if (!Number.isFinite(appId) || appId <= 0 || !name) continue;
    const parsedHours = Number.parseFloat(hoursOnRecord.replace(',', ''));
    const playtimeMinutes = Number.isFinite(parsedHours) ? Math.round(parsedHours * 60) : 0;
    games.push({
      appId,
      name,
      playtimeMinutes,
      headerImage: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
    });
  }

  return { profileName, steamId, games };
}

async function resolveVanityToSteamId(vanity: string, apiKey?: string): Promise<string | null> {
  if (apiKey) {
    const url = new URL('https://api.steampowered.com/ISteamUser/ResolveVanityURL/v0001/');
    url.searchParams.set('key', apiKey);
    url.searchParams.set('vanityurl', vanity);
    const resp = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (resp.ok) {
      const json = (await resp.json()) as { response?: { success?: number; steamid?: string } };
      if (json.response?.success === 1 && json.response.steamid && /^\d{17}$/.test(json.response.steamid)) {
        return json.response.steamid;
      }
    }
  }

  const xmlUrl = new URL(`https://steamcommunity.com/id/${encodeURIComponent(vanity)}/`);
  xmlUrl.searchParams.set('xml', '1');
  const xmlResp = await fetch(xmlUrl, { signal: AbortSignal.timeout(7000) });
  if (!xmlResp.ok) return null;
  const xml = await xmlResp.text();
  const steamId = extractXmlTag(xml, 'steamID64');
  return /^\d{17}$/.test(steamId) ? steamId : null;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  // Create WebRTC Host pairing room
  app.post('/api/rooms', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const hostLabel =
      typeof body.hostLabel === 'string' && body.hostLabel.trim().length > 0
        ? body.hostLabel.trim().slice(0, 48)
        : 'Meu PC Gamer';
    const gameTitle =
      typeof body.gameTitle === 'string' && body.gameTitle.trim().length > 0
        ? body.gameTitle.trim().slice(0, 80)
        : 'Sessão Steam Desktop';
    const appId =
      typeof body.appId === 'number' && Number.isInteger(body.appId) && body.appId > 0
        ? body.appId
        : null;

    const code = generatePairingCode();
    const hostToken = generateToken();
    const now = Date.now();

    const room: RoomState = {
      code,
      hostToken,
      clientToken: null,
      hostLabel,
      gameTitle,
      appId,
      createdAt: now,
      lastActivityAt: now,
      hostListeners: new Set(),
      clientListeners: new Set(),
      queuedForHost: [],
      queuedForClient: [],
    };
    rooms.set(code, room);

    res.status(201).json({
      code,
      hostToken,
      hostLabel,
      gameTitle,
      appId,
      expiresAt: now + ROOM_TTL_MS,
    });
  });

  // Join an existing room as remote browser client
  app.post('/api/rooms/:code/join', (req: Request, res: Response) => {
    const rawCode = String(req.params.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z0-9]{6}$/.test(rawCode)) {
      res.status(400).json({ error: 'Código de pareamento inválido. Use 6 letras ou números.' });
      return;
    }

    const room = rooms.get(rawCode);
    if (!room) {
      res.status(404).json({ error: 'Sala não encontrada ou expirada. Verifique o código no seu PC Host.' });
      return;
    }

    const clientToken = generateToken();
    room.clientToken = clientToken;
    room.lastActivityAt = Date.now();
    room.queuedForClient = [];

    dispatchToPeer(room, 'host', 'signal', {
      type: 'client-joined',
      payload: { joinedAt: Date.now() },
      from: 'client',
      timestamp: Date.now(),
    });

    res.json({
      code: room.code,
      clientToken,
      hostLabel: room.hostLabel,
      gameTitle: room.gameTitle,
      appId: room.appId,
    });
  });

  // SSE stream for signaling events
  app.get('/api/rooms/:code/events', (req: Request, res: Response) => {
    const rawCode = String(req.params.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const role = req.query.role === 'host' ? 'host' : req.query.role === 'client' ? 'client' : null;
    const token = typeof req.query.token === 'string' ? req.query.token : '';

    if (!/^[A-Z0-9]{6}$/.test(rawCode) || !role || !token) {
      res.status(400).json({ error: 'Parâmetros de conexão inválidos.' });
      return;
    }

    const room = rooms.get(rawCode);
    if (!room) {
      res.status(404).json({ error: 'Sala não encontrada.' });
      return;
    }

    const expectedToken = role === 'host' ? room.hostToken : room.clientToken;
    if (!expectedToken || !safeTokenEqual(token, expectedToken)) {
      res.status(403).json({ error: 'Token de sessão inválido.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    room.lastActivityAt = Date.now();
    const listeners = role === 'host' ? room.hostListeners : room.clientListeners;
    listeners.add(res);

    writeSseEvent(res, 'ready', { code: room.code, role });

    const queue = role === 'host' ? room.queuedForHost : room.queuedForClient;
    while (queue.length > 0) {
      const item = queue.shift();
      if (item) {
        writeSseEvent(res, 'signal', item);
      }
    }

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 20_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      listeners.delete(res);
    });
  });

  // Relay WebRTC SDP / ICE candidate / metadata signals
  app.post('/api/rooms/:code/signal', (req: Request, res: Response) => {
    const rawCode = String(req.params.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const room = rooms.get(rawCode);
    if (!room) {
      res.status(404).json({ error: 'Sala não encontrada.' });
      return;
    }

    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Autorização ausente.' });
      return;
    }

    let senderRole: PeerRole | null = null;
    if (safeTokenEqual(token, room.hostToken)) {
      senderRole = 'host';
    } else if (room.clientToken && safeTokenEqual(token, room.clientToken)) {
      senderRole = 'client';
    }

    if (!senderRole) {
      res.status(403).json({ error: 'Token inválido para esta sala.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const signalType = typeof body.type === 'string' ? body.type : '';
    const allowedTypes = new Set(['offer', 'answer', 'ice-candidate', 'stream-meta', 'bye']);
    if (!allowedTypes.has(signalType)) {
      res.status(400).json({ error: 'Tipo de sinal WebRTC não suportado.' });
      return;
    }

    room.lastActivityAt = Date.now();
    const targetRole: PeerRole = senderRole === 'host' ? 'client' : 'host';
    dispatchToPeer(room, targetRole, 'signal', {
      type: signalType,
      payload: body.payload ?? null,
      from: senderRole,
      timestamp: Date.now(),
    });

    res.json({ ok: true });
  });

  app.delete('/api/rooms/:code', (req: Request, res: Response) => {
    const rawCode = String(req.params.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const room = rooms.get(rawCode);
    if (!room) {
      res.status(404).json({ error: 'Sala não encontrada.' });
      return;
    }
    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !safeTokenEqual(token, room.hostToken)) {
      res.status(403).json({ error: 'Apenas o PC Host pode encerrar a sala.' });
      return;
    }

    dispatchToPeer(room, 'client', 'signal', {
      type: 'bye',
      payload: { reason: 'host_closed' },
      from: 'host',
      timestamp: Date.now(),
    });
    for (const listener of room.hostListeners) listener.end();
    for (const listener of room.clientListeners) listener.end();
    rooms.delete(rawCode);
    res.json({ ok: true });
  });

  // Search Steam Store games by name
  app.get('/api/steam/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 60) {
      res.status(400).json({ error: 'Digite entre 2 e 60 caracteres para buscar na Steam.' });
      return;
    }

    try {
      const url = new URL('https://store.steampowered.com/api/storesearch/');
      url.searchParams.set('term', q);
      url.searchParams.set('l', 'brazilian');
      url.searchParams.set('cc', 'BR');

      const resp = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (!resp.ok) {
        res.status(502).json({ error: 'Não foi possível consultar a loja da Steam no momento.' });
        return;
      }

      const data = (await resp.json()) as {
        items?: Array<{ id?: number; name?: string; tiny_image?: string }>;
      };

      const items = (data.items ?? [])
        .filter((item) => typeof item.id === 'number' && typeof item.name === 'string')
        .slice(0, 12)
        .map((item) => ({
          appId: item.id as number,
          name: item.name as string,
          headerImage: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.id}/header.jpg`,
        }));

      res.json({ items });
    } catch {
      res.status(502).json({ error: 'Tempo esgotado ao conectar com a Steam Store.' });
    }
  });

  // Fetch Steam game details by AppID
  app.get('/api/steam/app/:appId', async (req: Request, res: Response) => {
    const rawAppId = String(req.params.appId ?? '').trim();
    if (!/^\d{1,10}$/.test(rawAppId)) {
      res.status(400).json({ error: 'AppID da Steam inválido. Informe apenas números.' });
      return;
    }

    try {
      const url = new URL('https://store.steampowered.com/api/appdetails');
      url.searchParams.set('appids', rawAppId);
      url.searchParams.set('l', 'brazilian');

      const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!resp.ok) {
        res.status(502).json({ error: 'Falha ao consultar detalhes do jogo na Steam.' });
        return;
      }

      const json = (await resp.json()) as Record<
        string,
        {
          success?: boolean;
          data?: {
            steam_appid?: number;
            name?: string;
            short_description?: string;
            header_image?: string;
            genres?: Array<{ description?: string }>;
            controller_support?: string;
          };
        }
      >;

      const entry = json[rawAppId];
      if (!entry?.success || !entry.data) {
        res.status(404).json({ error: `Jogo com AppID ${rawAppId} não encontrado na Steam.` });
        return;
      }

      res.json({
        appId: entry.data.steam_appid ?? Number(rawAppId),
        name: entry.data.name ?? `Steam App ${rawAppId}`,
        shortDescription: entry.data.short_description ?? '',
        headerImage:
          entry.data.header_image ??
          `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${rawAppId}/header.jpg`,
        genres: (entry.data.genres ?? []).map((g) => g.description).filter(Boolean),
        controllerSupport: entry.data.controller_support ?? 'partial',
      });
    } catch {
      res.status(502).json({ error: 'Não foi possível alcançar os servidores da Steam.' });
    }
  });

  // Sync user's Steam library via SteamID64 or Vanity URL
  app.get('/api/steam/library', async (req: Request, res: Response) => {
    const identifierRaw = typeof req.query.identifier === 'string' ? req.query.identifier : '';
    const parsed = parseSteamIdentifier(identifierRaw);
    if (!parsed) {
      res.status(400).json({
        error: 'Informe um SteamID64 (17 dígitos), nome personalizado ou URL do seu perfil Steam.',
      });
      return;
    }

    const steamApiKey = process.env.STEAM_API_KEY?.trim();

    try {
      const steamId =
        parsed.kind === 'steamid64'
          ? parsed.value
          : await resolveVanityToSteamId(parsed.value, steamApiKey);

      if (!steamId) {
        res.status(404).json({
          error: 'Perfil Steam não encontrado. Confira o link ou use seu SteamID64 de 17 dígitos.',
        });
        return;
      }

      if (steamApiKey) {
        const apiUrl = new URL('https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/');
        apiUrl.searchParams.set('key', steamApiKey);
        apiUrl.searchParams.set('steamid', steamId);
        apiUrl.searchParams.set('include_appinfo', '1');
        apiUrl.searchParams.set('include_played_free_games', '1');
        apiUrl.searchParams.set('format', 'json');

        const apiResp = await fetch(apiUrl, { signal: AbortSignal.timeout(9000) });
        if (apiResp.ok) {
          const data = (await apiResp.json()) as {
            response?: {
              games?: Array<{
                appid: number;
                name?: string;
                playtime_forever?: number;
              }>;
            };
          };

          const rawGames = data.response?.games ?? [];
          if (rawGames.length > 0) {
            const games = rawGames
              .sort((a, b) => (b.playtime_forever ?? 0) - (a.playtime_forever ?? 0))
              .slice(0, 60)
              .map((g) => ({
                appId: g.appid,
                name: g.name ?? `App ${g.appid}`,
                playtimeMinutes: g.playtime_forever ?? 0,
                headerImage: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${g.appid}/header.jpg`,
              }));

            res.json({
              steamId,
              profileName: parsed.kind === 'vanity' ? parsed.value : `Jogador ${steamId.slice(-4)}`,
              source: 'webapi',
              games,
            });
            return;
          }
        }
      }

      // Public XML profile fallback (works without STEAM_API_KEY for public Steam profiles)
      const xmlUrl = new URL(`https://steamcommunity.com/profiles/${steamId}/games`);
      xmlUrl.searchParams.set('tab', 'all');
      xmlUrl.searchParams.set('xml', '1');

      const xmlResp = await fetch(xmlUrl, { signal: AbortSignal.timeout(9000) });
      if (!xmlResp.ok) {
        res.status(502).json({ error: 'Erro ao consultar biblioteca pública da Steam.' });
        return;
      }

      const xml = await xmlResp.text();
      if (xml.includes('<error>')) {
        res.status(403).json({
          error:
            'A lista de jogos deste perfil Steam está privada. Deixe "Detalhes de jogos" como Público na Steam ou adicione jogos pelo AppID.',
        });
        return;
      }

      const parsedXml = parsePublicGamesXml(xml);
      if (parsedXml.games.length === 0) {
        res.status(403).json({
          error:
            'Nenhum jogo público encontrado neste perfil. Verifique se "Detalhes de jogos" está público nas configurações de privacidade da Steam.',
        });
        return;
      }

      res.json({
        steamId: parsedXml.steamId || steamId,
        profileName: parsedXml.profileName || `Jogador ${steamId.slice(-4)}`,
        source: 'public_profile',
        games: parsedXml.games.slice(0, 60),
      });
    } catch {
      res.status(502).json({
        error: 'Não foi possível sincronizar com a Steam neste ambiente. Você pode adicionar jogos manualmente ou testar o stream agora.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VortexPlay server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp();
