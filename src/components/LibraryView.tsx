import { ExternalLink, Gamepad2, Play, Search, Trash2 } from 'lucide-react';
import {
  GameGenre,
  SteamGame,
  buildSteamRunUri,
  filterGames,
  formatPlaytime,
} from '../utils/steam';
import { GameCover } from './GameCover';

interface LibraryViewProps {
  games: SteamGame[];
  syncedProfileName: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedGenre: GameGenre;
  onSelectGenre: (genre: GameGenre) => void;
  controllerOnly: boolean;
  onToggleControllerOnly: () => void;
  onPlayGame: (game: SteamGame) => void;
  onRemoveGame: (appId: number) => void;
  onOpenConnect: () => void;
  onOpenSync: () => void;
}

const GENRES: GameGenre[] = ['Todos', 'Ação', 'Corrida', 'Aventura', 'Estratégia', 'Indie'];

export function LibraryView({
  games,
  syncedProfileName,
  searchQuery,
  onSearchChange,
  selectedGenre,
  onSelectGenre,
  controllerOnly,
  onToggleControllerOnly,
  onPlayGame,
  onRemoveGame,
  onOpenConnect,
  onOpenSync,
}: LibraryViewProps) {
  const featured = games[0];
  const filteredGames = filterGames(games, searchQuery, selectedGenre, controllerOnly);

  return (
    <div className="mx-auto max-w-[1440px] space-y-10 px-4 py-8 sm:px-6 lg:px-10">
      {/* Hero Spotlight */}
      {featured && (
        <section
          aria-label="Jogo em destaque"
          className="grid overflow-hidden rounded-2xl border border-white/10 bg-[#131A26] lg:grid-cols-12 lg:items-stretch"
        >
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-5 lg:p-10">
            <div>
              <p className="text-xs font-medium text-sky-400">
                {syncedProfileName
                  ? `Biblioteca Steam · ${syncedProfileName}`
                  : 'Pronto para jogar no navegador'}
              </p>
              <h1 className="font-display mt-3 text-3xl font-bold tracking-tight text-slate-50 text-balance sm:text-4xl">
                {featured.name}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
                <span>{featured.genre}</span>
                <span aria-hidden="true">·</span>
                <span>{formatPlaytime(featured.playtimeMinutes)} jogadas</span>
                <span aria-hidden="true">·</span>
                <span>
                  {featured.controllerSupport === 'full' ? 'Controle completo' : 'Teclado e mouse'}
                </span>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-slate-300">{featured.description}</p>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onPlayGame(featured)}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                Jogar no Navegador
              </button>
              <button
                type="button"
                onClick={onOpenConnect}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-white/15 bg-[#1B2434] px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-700"
              >
                Conectar ao Meu PC
              </button>
            </div>
          </div>

          <div className="relative min-h-[240px] lg:col-span-7">
            <GameCover
              src={featured.coverImage}
              alt={featured.name}
              title={featured.name}
              className="h-full w-full lg:absolute lg:inset-0"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#131A26] via-[#131A26]/30 to-transparent max-lg:bg-gradient-to-b"
            />
          </div>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <section aria-label="Sua biblioteca de jogos Steam" className="space-y-6">
        <div className="flex flex-col gap-4 border-b border-white/8 pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="font-display text-2xl font-bold text-slate-50">Sua Biblioteca</h2>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {filteredGames.length} de {games.length} jogos
            </span>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <label htmlFor="library-search-input" className="sr-only">
                Buscar jogo na biblioteca
              </label>
              <input
                id="library-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Buscar por nome ou AppID..."
                className="w-full rounded-lg border border-white/12 bg-[#131A26] py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={onToggleControllerOnly}
              aria-pressed={controllerOnly}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                controllerOnly
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                  : 'border-white/12 bg-[#131A26] text-slate-300 hover:text-white'
              }`}
            >
              <Gamepad2 className="h-4 w-4" aria-hidden="true" />
              Com Controle Total
            </button>
          </div>
        </div>

        {/* Genre Segmented Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Filtrar por gênero"
            className="flex flex-wrap items-center gap-1 rounded-lg bg-[#131A26] p-1"
          >
            {GENRES.map((genre) => {
              const active = selectedGenre === genre;
              return (
                <button
                  key={genre}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectGenre(genre)}
                  className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#1B2434] text-slate-50 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {genre}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenSync}
            className="text-xs font-medium text-sky-400 underline-offset-4 hover:underline"
          >
            + Importar conta Steam ou AppID
          </button>
        </div>

        {/* Populated Grid or Empty State */}
        {filteredGames.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#131A26] px-6 py-12 text-center">
            <p className="font-display text-lg font-semibold text-slate-100">
              Nenhum jogo encontrado com esses filtros
            </p>
            <p className="mt-2 text-sm text-slate-400">
              Limpe a busca ou importe novos títulos diretamente da sua conta Steam.
            </p>
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onSelectGenre('Todos');
                if (controllerOnly) onToggleControllerOnly();
              }}
              className="mt-5 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
            >
              Limpar filtros
            </button>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredGames.map((game) => (
              <article
                key={game.appId}
                data-testid={`game-card-${game.appId}`}
                className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#131A26] transition-colors hover:border-white/20"
              >
                <div className="relative aspect-4/3 overflow-hidden bg-[#0B0F17]">
                  <GameCover
                    src={game.coverImage}
                    alt={game.name}
                    title={game.name}
                    className="h-full w-full transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3 className="font-display line-clamp-1 text-base font-semibold text-slate-50">
                      {game.name}
                    </h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400 tabular-nums">
                      <span>{game.genre}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatPlaytime(game.playtimeMinutes)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{game.controllerSupport === 'full' ? 'Controle' : 'Teclado'}</span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 pt-3 border-t border-white/6">
                    <button
                      type="button"
                      onClick={() => onPlayGame(game)}
                      aria-label={`Jogar ${game.name} no navegador`}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      Jogar
                    </button>

                    <a
                      href={buildSteamRunUri(game.appId)}
                      aria-label={`Abrir ${game.name} no cliente Steam local`}
                      title="Abrir no Steam instalado neste PC"
                      className="rounded-lg border border-white/12 bg-[#0B0F17] p-2 text-slate-300 transition-colors hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>

                    {game.isUserSynced && (
                      <button
                        type="button"
                        onClick={() => onRemoveGame(game.appId)}
                        aria-label={`Remover ${game.name} da biblioteca`}
                        className="rounded-lg border border-white/12 bg-[#0B0F17] p-2 text-slate-400 transition-colors hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}

            <button
              type="button"
              onClick={onOpenSync}
              className="flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#131A26]/50 p-6 text-center transition-colors hover:border-sky-400/50 hover:bg-[#131A26]"
            >
              <span className="font-display text-base font-semibold text-slate-100">
                Adicionar jogo da Steam
              </span>
              <span className="mt-1.5 max-w-[24ch] text-xs leading-relaxed text-slate-400">
                Sincronize sua conta pública ou busque qualquer título pelo nome ou AppID.
              </span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
