import { FormEvent, useState } from 'react';
import { Loader2, Plus, Search, X } from 'lucide-react';
import {
  SteamGame,
  formatPlaytime,
  mapSteamGenresToLocal,
  validateSteamIdentifier,
} from '../utils/steam';
import { GameCover } from './GameCover';

interface SteamSyncModalProps {
  open: boolean;
  onClose: () => void;
  onImportGames: (games: SteamGame[], profileLabel?: string) => void;
}

interface StoreSearchItem {
  appId: number;
  name: string;
  headerImage: string;
}

export function SteamSyncModal({ open, onClose, onImportGames }: SteamSyncModalProps) {
  const [tab, setTab] = useState<'profile' | 'search'>('profile');
  const [identifier, setIdentifier] = useState('');
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncSuccess, setSyncSuccess] = useState<string | null>(null);

  const [storeQuery, setStoreQuery] = useState('');
  const [appIdInput, setAppIdInput] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<StoreSearchItem[]>([]);

  if (!open) return null;

  const handleSyncProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSyncError(null);
    setSyncSuccess(null);

    const validation = validateSteamIdentifier(identifier);
    if (!validation.valid) {
      setSyncError(validation.error ?? 'Identificador Steam inválido.');
      return;
    }

    setSyncLoading(true);
    try {
      const resp = await fetch(
        `/api/steam/library?identifier=${encodeURIComponent(validation.normalized)}`
      );
      const data = (await resp.json()) as {
        error?: string;
        profileName?: string;
        games?: Array<{
          appId: number;
          name: string;
          playtimeMinutes: number;
          headerImage: string;
        }>;
      };

      if (!resp.ok || !data.games) {
        setSyncError(data.error ?? 'Não foi possível importar esta biblioteca Steam.');
        return;
      }

      const imported: SteamGame[] = data.games.map((g) => ({
        appId: g.appId,
        name: g.name,
        genre: 'Ação',
        playtimeMinutes: g.playtimeMinutes,
        coverImage: g.headerImage,
        controllerSupport: 'full',
        cloudSaves: true,
        lastPlayedLabel: g.playtimeMinutes > 0 ? formatPlaytime(g.playtimeMinutes) : 'Na biblioteca',
        description: `Jogo sincronizado da conta Steam ${data.profileName ?? ''}. Pronto para iniciar via Host PC ou streaming.`,
        arcadeMode: 'spaceship',
        isUserSynced: true,
      }));

      onImportGames(imported, data.profileName);
      setSyncSuccess(`${imported.length} jogos importados da conta ${data.profileName ?? 'Steam'}.`);
    } catch {
      setSyncError('Erro de conexão ao consultar o servidor de sincronização Steam.');
    } finally {
      setSyncLoading(false);
    }
  };

  const handleSearchStore = async (e: FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    const q = storeQuery.trim();
    if (q.length < 2) {
      setSearchError('Digite pelo menos 2 letras do nome do jogo na Steam.');
      return;
    }

    setSearchLoading(true);
    try {
      const resp = await fetch(`/api/steam/search?q=${encodeURIComponent(q)}`);
      const data = (await resp.json()) as { error?: string; items?: StoreSearchItem[] };
      if (!resp.ok) {
        setSearchError(data.error ?? 'Erro ao buscar na loja Steam.');
        return;
      }
      setSearchResults(data.items ?? []);
      if ((data.items ?? []).length === 0) {
        setSearchError('Nenhum título encontrado com esse termo.');
      }
    } catch {
      setSearchError('Falha de rede ao consultar a Steam Store.');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleAddByAppId = async (targetAppId: number | string) => {
    setSearchError(null);
    const cleaned = String(targetAppId).trim();
    if (!/^\d{1,10}$/.test(cleaned)) {
      setSearchError('Informe um AppID numérico válido (ex: 1091500 ou 730).');
      return;
    }

    setSearchLoading(true);
    try {
      const resp = await fetch(`/api/steam/app/${cleaned}`);
      const data = (await resp.json()) as {
        error?: string;
        appId?: number;
        name?: string;
        shortDescription?: string;
        headerImage?: string;
        genres?: string[];
        controllerSupport?: string;
      };

      if (!resp.ok || !data.appId || !data.name) {
        setSearchError(data.error ?? 'AppID não encontrado na Steam.');
        return;
      }

      const game: SteamGame = {
        appId: data.appId,
        name: data.name,
        genre: mapSteamGenresToLocal(data.genres ?? []),
        playtimeMinutes: 0,
        coverImage: data.headerImage ?? '',
        controllerSupport: data.controllerSupport === 'full' ? 'full' : 'partial',
        cloudSaves: true,
        lastPlayedLabel: 'Adicionado agora',
        description:
          data.shortDescription || 'Título Steam adicionado manualmente para streaming remoto.',
        arcadeMode: 'dungeon',
        isUserSynced: true,
      };

      onImportGames([game]);
      onClose();
    } catch {
      setSearchError('Não foi possível buscar os detalhes deste AppID.');
    } finally {
      setSearchLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="steam-sync-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-white/12 bg-[#131A26] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="steam-sync-title" className="font-display text-xl font-bold text-slate-50">
              Sincronizar Biblioteca Steam
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Importe sua lista de jogos pública da Steam ou adicione títulos por nome ou AppID.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de sincronização"
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/6 hover:text-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="mt-5 flex gap-1 rounded-lg bg-[#0B0F17] p-1">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`flex-1 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              tab === 'profile'
                ? 'bg-[#1B2434] text-slate-50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Perfil Steam (SteamID)
          </button>
          <button
            type="button"
            onClick={() => setTab('search')}
            className={`flex-1 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              tab === 'search'
                ? 'bg-[#1B2434] text-slate-50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Buscar Jogo / AppID
          </button>
        </div>

        {tab === 'profile' ? (
          <form onSubmit={handleSyncProfile} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="steam-identifier-input"
                className="block text-sm font-medium text-slate-200"
              >
                SteamID64, nome personalizado ou URL do perfil
              </label>
              <input
                id="steam-identifier-input"
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Ex: https://steamcommunity.com/id/seu_perfil ou 76561198..."
                className="mt-2 w-full rounded-lg border border-white/12 bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <p className="mt-2 text-xs text-slate-400">
                Em Privacidade na Steam, deixe &ldquo;Detalhes de jogos&rdquo; como Público para
                importar automaticamente sem precisar de senha.
              </p>
            </div>

            {syncError && (
              <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">
                {syncError}
              </p>
            )}
            {syncSuccess && (
              <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-300">
                {syncSuccess}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/6"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={syncLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-60"
              >
                {syncLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Importar Jogos
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            <form onSubmit={handleSearchStore} className="flex gap-2">
              <label htmlFor="steam-store-search" className="sr-only">
                Buscar jogo na Steam
              </label>
              <input
                id="steam-store-search"
                type="text"
                value={storeQuery}
                onChange={(e) => setStoreQuery(e.target.value)}
                placeholder="Nome do jogo (ex: Hades, Elden Ring, Counter-Strike)"
                className="flex-1 rounded-lg border border-white/12 bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={searchLoading}
                className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                Buscar
              </button>
            </form>

            <div className="flex items-center gap-2 border-t border-white/8 pt-4">
              <label htmlFor="steam-appid-input" className="sr-only">
                Adicionar por AppID da Steam
              </label>
              <input
                id="steam-appid-input"
                type="text"
                inputMode="numeric"
                value={appIdInput}
                onChange={(e) => setAppIdInput(e.target.value)}
                placeholder="Ou digite um AppID direto (ex: 413150)"
                className="flex-1 rounded-lg border border-white/12 bg-[#0B0F17] px-3.5 py-2 text-sm font-mono text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={searchLoading}
                onClick={() => handleAddByAppId(appIdInput)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-[#1B2434] px-3.5 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Adicionar AppID
              </button>
            </div>

            {searchError && (
              <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-sm text-rose-300">
                {searchError}
              </p>
            )}

            {searchResults.length > 0 && (
              <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {searchResults.map((item) => (
                  <li
                    key={item.appId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#0B0F17] p-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <GameCover
                        src={item.headerImage}
                        alt={item.name}
                        title={item.name}
                        className="h-11 w-20 shrink-0 rounded-md"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-100">{item.name}</p>
                        <p className="font-mono text-xs text-slate-400 tabular-nums">
                          AppID {item.appId}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddByAppId(item.appId)}
                      className="shrink-0 rounded-lg bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500 hover:text-slate-950"
                    >
                      Adicionar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
