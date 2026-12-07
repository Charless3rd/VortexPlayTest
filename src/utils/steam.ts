export type GameGenre = 'Todos' | 'Ação' | 'Corrida' | 'Aventura' | 'Estratégia' | 'Indie';

export type StreamPresetId = '720p60' | '1080p60' | '1440p120';

export interface StreamPreset {
  id: StreamPresetId;
  label: string;
  resolution: string;
  width: number;
  height: number;
  fps: number;
  maxBitrateMbps: number;
}

export interface SteamGame {
  appId: number;
  name: string;
  genre: Exclude<GameGenre, 'Todos'>;
  playtimeMinutes: number;
  coverImage: string;
  controllerSupport: 'full' | 'partial' | 'keyboard';
  cloudSaves: boolean;
  lastPlayedLabel: string;
  description: string;
  arcadeMode?: 'spaceship' | 'drift' | 'dungeon';
  isUserSynced?: boolean;
}

export interface PairedHostRecord {
  id: string;
  name: string;
  lastCode: string;
  lastConnectedAt: string;
  resolution: StreamPresetId;
}

export const STREAM_PRESETS: StreamPreset[] = [
  {
    id: '720p60',
    label: 'Economia de Dados (720p · 60 FPS)',
    resolution: '1280×720',
    width: 1280,
    height: 720,
    fps: 60,
    maxBitrateMbps: 8,
  },
  {
    id: '1080p60',
    label: 'Equilibrado Full HD (1080p · 60 FPS)',
    resolution: '1920×1080',
    width: 1920,
    height: 1080,
    fps: 60,
    maxBitrateMbps: 20,
  },
  {
    id: '1440p120',
    label: 'Alta Fidelidade (1440p · 120 FPS)',
    resolution: '2560×1440',
    width: 2560,
    height: 1440,
    fps: 120,
    maxBitrateMbps: 40,
  },
];

export const STARTER_GAMES: SteamGame[] = [
  {
    appId: 1091500,
    name: 'Citadel Protocol: Subterra',
    genre: 'Ação',
    playtimeMinutes: 2550,
    coverImage: '/src/assets/images/hero_cloud_gaming_1796655300521.jpg',
    controllerSupport: 'full',
    cloudSaves: true,
    lastPlayedLabel: 'Ontem',
    description:
      'Explore cidadelas subterrâneas com suporte completo a controle Xbox/DualSense, salvamento na nuvem Steam e stream em 60 FPS.',
    arcadeMode: 'dungeon',
  },
  {
    appId: 1888930,
    name: 'Iron Vanguard: Mecha Frame',
    genre: 'Ação',
    playtimeMinutes: 1420,
    coverImage: '/src/assets/images/game_cover_mecha_1796655299936.jpg',
    controllerSupport: 'full',
    cloudSaves: true,
    lastPlayedLabel: 'Há 3 dias',
    description:
      'Combate tático de mechas pesados com baixa latência de mira e mapeamento direto de gatilhos analógicos.',
    arcadeMode: 'spaceship',
  },
  {
    appId: 1551360,
    name: 'Touge Apex: Midnight Drift',
    genre: 'Corrida',
    playtimeMinutes: 980,
    coverImage: '/src/assets/images/game_cover_drift_1796655299728.jpg',
    controllerSupport: 'full',
    cloudSaves: true,
    lastPlayedLabel: 'Há 5 dias',
    description:
      'Corridas noturnas na serra com resposta instantânea de direção via teclado ou controle virtual.',
    arcadeMode: 'drift',
  },
  {
    appId: 367520,
    name: 'Cathedral of Ash',
    genre: 'Aventura',
    playtimeMinutes: 3180,
    coverImage: '/src/assets/images/game_cover_hollow_1796655300755.jpg',
    controllerSupport: 'full',
    cloudSaves: true,
    lastPlayedLabel: 'Semana passada',
    description:
      'Metroidvania gótico de precisão feito sob medida para jogar no navegador ou celular com D-Pad responsivo.',
    arcadeMode: 'dungeon',
  },
  {
    appId: 281990,
    name: 'Orbital Dreadnought Command',
    genre: 'Estratégia',
    playtimeMinutes: 4610,
    coverImage: '/src/assets/images/game_cover_starship_1796655301043.jpg',
    controllerSupport: 'keyboard',
    cloudSaves: true,
    lastPlayedLabel: 'Há 2 semanas',
    description:
      'Comande frotas espaciais em tempo real com captura de mouse absoluta e atalhos de teclado completos.',
    arcadeMode: 'spaceship',
  },
];

export function formatPlaytime(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0 min';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = minutes / 60;
  return `${hours.toFixed(1).replace('.', ',')} h`;
}

export function normalizePairingCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function isValidPairingCode(input: string): boolean {
  return /^[A-Z0-9]{6}$/.test(normalizePairingCode(input));
}

export function formatPairingCodeDisplay(code: string): string {
  const clean = normalizePairingCode(code);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3)}`;
}

export function validateSteamIdentifier(input: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      error: 'Digite seu SteamID64, nome de perfil ou URL da comunidade Steam.',
    };
  }

  if (/^\d{17}$/.test(trimmed)) {
    return { valid: true, normalized: trimmed };
  }

  if (/^[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) {
    return { valid: true, normalized: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.hostname === 'steamcommunity.com' || parsed.hostname === 'www.steamcommunity.com') &&
      (/^\/profiles\/\d{17}\/?$/.test(parsed.pathname) ||
        /^\/id\/[a-zA-Z0-9_-]{2,64}\/?$/.test(parsed.pathname))
    ) {
      return { valid: true, normalized: trimmed };
    }
  } catch {
    // fall through to invalid
  }

  return {
    valid: false,
    normalized: trimmed,
    error: 'Formato inválido. Ex: 76561198000000000 ou https://steamcommunity.com/id/seu_perfil',
  };
}

export function filterGames(
  games: SteamGame[],
  query: string,
  genre: GameGenre,
  controllerOnly = false
): SteamGame[] {
  const q = query.trim().toLowerCase();
  return games.filter((game) => {
    if (genre !== 'Todos' && game.genre !== genre) return false;
    if (controllerOnly && game.controllerSupport !== 'full') return false;
    if (!q) return true;
    return (
      game.name.toLowerCase().includes(q) ||
      game.genre.toLowerCase().includes(q) ||
      String(game.appId).includes(q)
    );
  });
}

export function mapSteamGenresToLocal(genres: string[]): Exclude<GameGenre, 'Todos'> {
  const joined = genres.join(' ').toLowerCase();
  if (joined.includes('racing') || joined.includes('corrida')) return 'Corrida';
  if (joined.includes('strategy') || joined.includes('estratégia')) return 'Estratégia';
  if (joined.includes('adventure') || joined.includes('aventura')) return 'Aventura';
  if (joined.includes('indie')) return 'Indie';
  return 'Ação';
}

export function buildSteamRunUri(appId: number): string {
  const safeId = Math.max(1, Math.floor(appId));
  return `steam://rungameid/${safeId}`;
}

export function getPresetById(id: StreamPresetId): StreamPreset {
  return STREAM_PRESETS.find((p) => p.id === id) ?? STREAM_PRESETS[1];
}

export function buildCloudServiceUrl(
  provider: 'geforcenow' | 'boosteroid',
  gameName: string
): string {
  const encoded = encodeURIComponent(gameName.trim());
  if (provider === 'geforcenow') {
    return encoded
      ? `https://play.geforcenow.com/mall/#/layout/games?search=${encoded}`
      : 'https://play.geforcenow.com/';
  }
  return encoded
    ? `https://cloud.boosteroid.com/application?search=${encoded}`
    : 'https://cloud.boosteroid.com/';
}

export function normalizeMacAddress(input: string): string {
  const hex = input.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 12);
  const pairs = hex.match(/.{1,2}/g) ?? [];
  return pairs.join(':');
}

export function isValidMacAddress(input: string): boolean {
  return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(normalizeMacAddress(input));
}

export function validateEmbedUrl(input: string): {
  valid: boolean;
  url: string;
  error?: string;
} {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      valid: false,
      url: '',
      error: 'Informe a URL HTTPS do seu servidor (ex: Render, Sunshine Web ou jogo WebGL).',
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        url: '',
        error: 'A URL precisa começar com https:// ou http://.',
      };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return {
      valid: false,
      url: '',
      error: 'URL inválida. Exemplo: https://meu-jogo.onrender.com',
    };
  }
}
