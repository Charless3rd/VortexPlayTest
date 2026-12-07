import { FormEvent, useRef, useState } from 'react';
import {
  Cloud,
  ExternalLink,
  Gamepad2,
  Globe,
  Maximize2,
  Minimize2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { buildCloudServiceUrl, validateEmbedUrl } from '../utils/steam';
import { VirtualGamepad, VirtualInputEvent } from './VirtualGamepad';

export type CloudProvider = 'geforcenow' | 'boosteroid' | 'custom';

interface CloudViewportProps {
  initialGameName: string;
  initialProvider?: CloudProvider;
  initialCustomUrl?: string;
  onExit: () => void;
}

export function CloudViewport({
  initialGameName,
  initialProvider = 'geforcenow',
  initialCustomUrl = '',
  onExit,
}: CloudViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const [provider, setProvider] = useState<CloudProvider>(initialProvider);
  const [gameName, setGameName] = useState(initialGameName);
  const [customUrlInput, setCustomUrlInput] = useState(initialCustomUrl);
  const [activeEmbedUrl, setActiveEmbedUrl] = useState<string | null>(() => {
    if (initialProvider === 'custom' && initialCustomUrl) {
      const check = validateEmbedUrl(initialCustomUrl);
      return check.valid ? check.url : null;
    }
    return null;
  });
  const [urlError, setUrlError] = useState<string | null>(null);
  const [tryExternalIframe, setTryExternalIframe] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const externalUrl =
    provider === 'custom'
      ? activeEmbedUrl ?? ''
      : buildCloudServiceUrl(provider, gameName);

  const handleLoadCustomUrl = (e: FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    const check = validateEmbedUrl(customUrlInput);
    if (!check.valid) {
      setUrlError(check.error ?? 'URL inválida.');
      return;
    }
    setActiveEmbedUrl(check.url);
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await containerRef.current?.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleVirtualInput = (event: VirtualInputEvent) => {
    // Dispatch synthetic KeyboardEvent on window / iframe when same-origin
    const targetWindow = iframeRef.current?.contentWindow;
    const eventType = event.pressed ? 'keydown' : 'keyup';
    try {
      targetWindow?.dispatchEvent(
        new KeyboardEvent(eventType, { code: event.code, key: event.key, bubbles: true })
      );
    } catch {
      // cross-origin iframes reject synthetic dispatch silently
    }
  };

  return (
    <section
      ref={containerRef}
      data-testid="cloud-viewport"
      className="flex min-h-[calc(100vh-64px)] flex-col bg-[#05070C]"
    >
      {/* Cloud Player Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0B0F17] px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Cloud className="h-5 w-5 shrink-0 text-sky-400" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="font-display truncate text-base font-semibold text-slate-50">
              {gameName || 'Tela de Nuvem VortexPlay'}
            </h1>
          </div>
        </div>

        {/* Provider Tabs */}
        <div
          role="tablist"
          aria-label="Provedor na nuvem"
          className="flex flex-wrap items-center gap-1 rounded-lg bg-[#131A26] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={provider === 'geforcenow'}
            onClick={() => {
              setProvider('geforcenow');
              setTryExternalIframe(false);
            }}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              provider === 'geforcenow'
                ? 'bg-[#1B2434] text-slate-50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            GeForce NOW
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={provider === 'boosteroid'}
            onClick={() => {
              setProvider('boosteroid');
              setTryExternalIframe(false);
            }}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              provider === 'boosteroid'
                ? 'bg-[#1B2434] text-slate-50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Boosteroid
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={provider === 'custom'}
            onClick={() => setProvider('custom')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              provider === 'custom'
                ? 'bg-[#1B2434] text-slate-50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Servidor Próprio / Render
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {provider === 'custom' && activeEmbedUrl && (
            <button
              type="button"
              onClick={() => setShowTouchPad((v) => !v)}
              aria-pressed={showTouchPad}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                showTouchPad
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                  : 'border-white/12 bg-[#131A26] text-slate-300 hover:text-white'
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
              Controle na Tela
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            className="rounded-lg border border-white/12 bg-[#131A26] p-1.5 text-slate-300 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Fechar Tela
          </button>
        </div>
      </div>

      {/* Main Dedicated Screen Area */}
      <div className="relative flex flex-1 flex-col items-center justify-center p-4 sm:p-6">
        {provider === 'custom' ? (
          activeEmbedUrl ? (
            <div className="relative flex w-full max-w-6xl flex-1 flex-col">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span className="truncate font-mono">{activeEmbedUrl}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveEmbedUrl(null)}
                    className="text-sky-400 hover:underline"
                  >
                    Trocar URL
                  </button>
                  <a
                    href={activeEmbedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                  >
                    Abrir externo
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
              <iframe
                ref={iframeRef}
                src={activeEmbedUrl}
                title={gameName || 'Jogo embutido no VortexPlay'}
                allow="autoplay; fullscreen; gamepad; pointer-lock; clipboard-read; clipboard-write"
                className="min-h-[68vh] w-full flex-1 rounded-xl border border-white/12 bg-black"
              />
              {showTouchPad && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                  <VirtualGamepad onInput={handleVirtualInput} />
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleLoadCustomUrl}
              className="w-full max-w-xl space-y-5 rounded-2xl border border-white/12 bg-[#131A26] p-6 sm:p-8"
            >
              <div className="flex items-center gap-2.5">
                <Globe className="h-5 w-5 text-sky-400" aria-hidden="true" />
                <h2 className="font-display text-xl font-semibold text-slate-50">
                  Embutir Jogo no Render ou Servidor WebRTC
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-slate-400">
                Cole o link do seu jogo hospedado no Render (HTML5/WebGL) ou do seu servidor
                Sunshine/Selkies na nuvem para rodar dentro desta tela do VortexPlay.
              </p>

              <div>
                <label htmlFor="custom-embed-url" className="block text-sm font-medium text-slate-200">
                  URL HTTPS do jogo ou stream
                </label>
                <input
                  id="custom-embed-url"
                  type="url"
                  value={customUrlInput}
                  onChange={(e) => setCustomUrlInput(e.target.value)}
                  placeholder="https://meu-jogo.onrender.com"
                  className="mt-2 w-full rounded-lg border border-white/12 bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>

              {urlError && (
                <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">
                  {urlError}
                </p>
              )}

              <button
                type="submit"
                className="rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
              >
                Carregar Nesta Tela
              </button>
            </form>
          )
        ) : tryExternalIframe ? (
          <div className="flex w-full max-w-6xl flex-1 flex-col">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
              <span>
                Se a janela abaixo ficar bloqueada ou cinza, o provedor recusou exibição em iframe por segurança do navegador.
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-sky-300 underline"
                >
                  Abrir no player oficial
                </a>
                <button
                  type="button"
                  onClick={() => setTryExternalIframe(false)}
                  className="text-slate-300 hover:text-white"
                >
                  Voltar ao aviso
                </button>
              </div>
            </div>
            <iframe
              src={externalUrl}
              title={`Player ${provider}`}
              allow="autoplay; fullscreen; gamepad; pointer-lock"
              className="min-h-[68vh] w-full flex-1 rounded-xl border border-white/12 bg-black"
            />
          </div>
        ) : (
          <div className="w-full max-w-2xl space-y-6 rounded-2xl border border-white/12 bg-[#131A26] p-6 sm:p-8">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-400" aria-hidden="true" />
              <div>
                <h2 className="font-display text-xl font-bold text-slate-50">
                  {provider === 'geforcenow' ? 'GeForce NOW' : 'Boosteroid'} bloqueia tela embutida por segurança
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  Os provedores oficiais enviam o cabeçalho de proteção{' '}
                  <code className="font-mono text-xs text-sky-300">X-Frame-Options</code> para
                  impedir que outros sites exibam a tela de login da NVIDIA/Steam dentro de um{' '}
                  <code className="font-mono text-xs text-sky-300">iframe</code>.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="cloud-viewport-game" className="block text-xs font-medium text-slate-400">
                Jogo selecionado para buscar no provedor
              </label>
              <input
                id="cloud-viewport-game"
                type="text"
                value={gameName}
                onChange={(e) => setGameName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400"
              >
                Iniciar {provider === 'geforcenow' ? 'GeForce NOW' : 'Boosteroid'}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={() => setTryExternalIframe(true)}
                className="rounded-lg border border-white/15 bg-[#1B2434] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700"
              >
                Tentar incorporar aqui mesmo
              </button>

              <button
                type="button"
                onClick={() => setProvider('custom')}
                className="text-sm font-medium text-sky-400 hover:underline"
              >
                Usar meu servidor / Render
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
