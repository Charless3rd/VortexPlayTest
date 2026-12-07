import { FormEvent, useState } from 'react';
import {
  ArrowRight,
  Cloud,
  Copy,
  Check,
  Laptop,
  Loader2,
  Play,
  Power,
  Trash2,
} from 'lucide-react';
import {
  PairedHostRecord,
  STREAM_PRESETS,
  SteamGame,
  StreamPresetId,
  formatPairingCodeDisplay,
  isValidMacAddress,
  isValidPairingCode,
  normalizeMacAddress,
  normalizePairingCode,
} from '../utils/steam';

interface ConnectPcViewProps {
  games: SteamGame[];
  presetId: StreamPresetId;
  onChangePreset: (id: StreamPresetId) => void;
  pairedHosts: PairedHostRecord[];
  onRemoveHost: (id: string) => void;
  onStartRemoteSession: (params: {
    roomCode: string;
    hostLabel: string;
    gameTitle: string;
    remoteStream: MediaStream;
    dataChannel: RTCDataChannel | null;
    peerConnection: RTCPeerConnection;
  }) => void;
  onStartDemoPlay: (game?: SteamGame) => void;
  onOpenCloudScreen: (params: {
    gameName: string;
    provider: 'geforcenow' | 'boosteroid' | 'custom';
  }) => void;
}

export function ConnectPcView({
  games,
  presetId,
  onChangePreset,
  pairedHosts,
  onRemoveHost,
  onStartRemoteSession,
  onStartDemoPlay,
  onOpenCloudScreen,
}: ConnectPcViewProps) {
  const [mode, setMode] = useState<'cloud' | 'pc' | 'wol'>('cloud');

  // PC pairing state
  const [codeInput, setCodeInput] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Cloud search state
  const [cloudSearch, setCloudSearch] = useState(games[0]?.name ?? '');

  // Wake-on-LAN state
  const [macInput, setMacInput] = useState('');
  const [wolError, setWolError] = useState<string | null>(null);
  const [wolCommand, setWolCommand] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const handleConnect = async (e: FormEvent, overrideCode?: string) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    const normalized = normalizePairingCode(overrideCode ?? codeInput);
    if (!isValidPairingCode(normalized)) {
      setErrorMsg('Informe o código de 6 caracteres exibido no seu PC Host (ex: K9X-42M).');
      return;
    }

    setConnecting(true);
    setStatusMsg('Localizando sala do PC Host...');

    try {
      const joinResp = await fetch(`/api/rooms/${normalized}/join`, { method: 'POST' });
      const joinData = (await joinResp.json()) as {
        error?: string;
        clientToken?: string;
        hostLabel?: string;
        gameTitle?: string;
      };

      if (!joinResp.ok || !joinData.clientToken) {
        setErrorMsg(joinData.error ?? 'Não foi possível entrar nesta sala.');
        setConnecting(false);
        setStatusMsg(null);
        return;
      }

      const token = joinData.clientToken;
      const hostLabel = joinData.hostLabel ?? 'PC Host';
      const gameTitle = joinData.gameTitle ?? 'Sessão Steam';

      setStatusMsg(`Conectado a ${hostLabel}. Aguardando vídeo WebRTC...`);

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });

      let activeDataChannel: RTCDataChannel | null = null;
      pc.ondatachannel = (ev) => {
        activeDataChannel = ev.channel;
      };

      const es = new EventSource(
        `/api/rooms/${normalized}/events?role=client&token=${encodeURIComponent(token)}`
      );

      const timeoutId = setTimeout(() => {
        if (pc.connectionState !== 'connected') {
          es.close();
          pc.close();
          setConnecting(false);
          setStatusMsg(null);
          setErrorMsg(
            'A sala foi encontrada, mas o PC Host ainda não iniciou a captura de tela. Inicie o vídeo no PC Host e tente novamente.'
          );
        }
      }, 15000);

      pc.ontrack = (ev) => {
        clearTimeout(timeoutId);
        const stream = ev.streams[0];
        if (stream) {
          setConnecting(false);
          onStartRemoteSession({
            roomCode: normalized,
            hostLabel,
            gameTitle,
            remoteStream: stream,
            dataChannel: activeDataChannel,
            peerConnection: pc,
          });
        }
      };

      pc.onicecandidate = async (ev) => {
        if (!ev.candidate) return;
        await fetch(`/api/rooms/${normalized}/signal`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ type: 'ice-candidate', payload: ev.candidate }),
        }).catch(() => {});
      };

      es.addEventListener('signal', async (ev) => {
        const msg = JSON.parse((ev as MessageEvent).data) as {
          type: string;
          payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
        };

        if (msg.type === 'offer') {
          await pc.setRemoteDescription(
            new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit)
          );
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await fetch(`/api/rooms/${normalized}/signal`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ type: 'answer', payload: answer }),
          });
        } else if (msg.type === 'ice-candidate') {
          await pc
            .addIceCandidate(new RTCIceCandidate(msg.payload as RTCIceCandidateInit))
            .catch(() => {});
        } else if (msg.type === 'bye') {
          clearTimeout(timeoutId);
          es.close();
          pc.close();
          setConnecting(false);
          setErrorMsg('O PC Host encerrou a transmissão.');
        }
      });
    } catch {
      setErrorMsg('Falha de conexão ao tentar parear com o PC Host.');
      setConnecting(false);
      setStatusMsg(null);
    }
  };

  const handleGenerateWol = (e: FormEvent) => {
    e.preventDefault();
    setWolError(null);
    const formatted = normalizeMacAddress(macInput);
    if (!isValidMacAddress(formatted)) {
      setWolError('Digite um endereço MAC válido com 12 caracteres hexadecimais (ex: AA:BB:CC:11:22:33).');
      setWolCommand(null);
      return;
    }
    setWolCommand(`wakeonlan ${formatted}`);
  };

  const handleCopyWol = async () => {
    if (!wolCommand) return;
    await navigator.clipboard?.writeText(wolCommand).catch(() => {});
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-8 px-4 py-8 sm:px-6 lg:px-10">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-50 sm:text-3xl">
          Conectar e Jogar sem Deixar o PC Ligado
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-400">
          Escolha jogar seus jogos Steam pela nuvem (com seu computador desligado), parear um PC
          ligado por WebRTC ou configurar despertar sob demanda via Wake-on-LAN.
        </p>
      </div>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="Modos de conexão"
        className="inline-flex flex-wrap gap-1 rounded-xl bg-[#131A26] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'cloud'}
          onClick={() => setMode('cloud')}
          className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            mode === 'cloud'
              ? 'bg-[#1B2434] text-slate-50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Cloud className="h-4 w-4 text-sky-400" aria-hidden="true" />
          Nuvem (PC Desligado)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'pc'}
          onClick={() => setMode('pc')}
          className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            mode === 'pc'
              ? 'bg-[#1B2434] text-slate-50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Laptop className="h-4 w-4 text-sky-400" aria-hidden="true" />
          Parear Meu PC (WebRTC)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'wol'}
          onClick={() => setMode('wol')}
          className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            mode === 'wol'
              ? 'bg-[#1B2434] text-slate-50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Power className="h-4 w-4 text-sky-400" aria-hidden="true" />
          Ligar PC Só Quando For Jogar
        </button>
      </div>

      {mode === 'cloud' && (
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="space-y-6 rounded-2xl border border-white/10 bg-[#131A26] p-6 lg:col-span-7">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-50">
                Rodar sua conta Steam em GPUs na nuvem
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Serviços como GeForce NOW (tem plano gratuito) e Boosteroid conectam sua conta Steam
                e rodam os jogos direto no navegador enquanto seu PC de casa fica desligado.
              </p>
            </div>

            <div>
              <label htmlFor="cloud-game-input" className="block text-sm font-medium text-slate-200">
                Jogo Steam que deseja abrir na nuvem
              </label>
              <input
                id="cloud-game-input"
                type="text"
                value={cloudSearch}
                onChange={(e) => setCloudSearch(e.target.value)}
                placeholder="Ex: Counter-Strike 2, Elden Ring, Cyberpunk 2077"
                className="mt-2 w-full rounded-lg border border-white/12 bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  onOpenCloudScreen({ gameName: cloudSearch, provider: 'geforcenow' })
                }
                className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400"
              >
                Abrir na Tela do GeForce NOW
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenCloudScreen({ gameName: cloudSearch, provider: 'boosteroid' })
                }
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#1B2434] px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-700"
              >
                Abrir no Boosteroid
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenCloudScreen({ gameName: cloudSearch, provider: 'custom' })
                }
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#0B0F17] px-4 py-2.5 text-sm font-medium text-sky-300 transition-colors hover:border-sky-400/50"
              >
                Embutir Jogo (Render / Servidor)
              </button>
            </div>

            {games.length > 0 && (
              <div className="border-t border-white/8 pt-5">
                <p className="text-xs font-medium text-slate-400">
                  Atalhos rápidos da sua biblioteca
                </p>
                <ul className="mt-3 space-y-2">
                  {games.slice(0, 5).map((g) => (
                    <li
                      key={g.appId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#0B0F17] px-4 py-2.5"
                    >
                      <span className="text-sm font-medium text-slate-100">{g.name}</span>
                      <div className="flex items-center gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCloudScreen({ gameName: g.name, provider: 'geforcenow' })
                          }
                          className="font-medium text-sky-400 hover:underline"
                        >
                          GeForce NOW
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCloudScreen({ gameName: g.name, provider: 'boosteroid' })
                          }
                          className="font-medium text-slate-300 hover:underline"
                        >
                          Boosteroid
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <aside className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#131A26] p-6 lg:col-span-5">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-50">
                Testar Player do VortexPlay Agora
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Quer testar teclado, mouse e controle virtual direto nesta aba sem precisar de conta
                externa ou PC ligado?
              </p>
            </div>
            <button
              type="button"
              onClick={() => onStartDemoPlay()}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#1B2434] px-4 py-2.5 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-700"
            >
              <Play className="h-4 w-4 text-sky-400" aria-hidden="true" />
              Testar Stream no Navegador
            </button>
          </aside>
        </div>
      )}

      {mode === 'pc' && (
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="rounded-2xl border border-white/10 bg-[#131A26] p-6 lg:col-span-7">
            <form onSubmit={(e) => handleConnect(e)} className="space-y-5">
              <div>
                <label htmlFor="pairing-code-input" className="block text-sm font-medium text-slate-200">
                  Código de Pareamento (6 dígitos)
                </label>
                <input
                  id="pairing-code-input"
                  type="text"
                  maxLength={7}
                  value={codeInput}
                  onChange={(e) => setCodeInput(formatPairingCodeDisplay(e.target.value))}
                  placeholder="Ex: K9X-42M"
                  className="mt-2 w-full rounded-lg border border-white/12 bg-[#0B0F17] px-4 py-3 font-mono text-lg tracking-widest text-slate-50 uppercase placeholder:text-sm placeholder:tracking-normal placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="connect-preset-select" className="block text-sm font-medium text-slate-200">
                  Perfil de Qualidade e Banda
                </label>
                <select
                  id="connect-preset-select"
                  value={presetId}
                  onChange={(e) => onChangePreset(e.target.value as StreamPresetId)}
                  className="mt-2 w-full rounded-lg border border-white/12 bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
                >
                  {STREAM_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — até {p.maxBitrateMbps} Mbps
                    </option>
                  ))}
                </select>
              </div>

              {errorMsg && (
                <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">
                  {errorMsg}
                </p>
              )}
              {statusMsg && !errorMsg && (
                <p role="status" className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-sm text-sky-200">
                  {statusMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={connecting}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-60"
              >
                {connecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                )}
                Conectar e Abrir Stream
              </button>
            </form>

            {pairedHosts.length > 0 && (
              <div className="mt-8 border-t border-white/8 pt-6">
                <h2 className="text-sm font-semibold text-slate-200">PCs pareados recentemente</h2>
                <ul className="mt-3 space-y-2">
                  {pairedHosts.map((host) => (
                    <li
                      key={host.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#0B0F17] px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <Laptop className="h-4 w-4 text-sky-400" aria-hidden="true" />
                        <div>
                          <p className="text-sm font-medium text-slate-100">{host.name}</p>
                          <p className="font-mono text-xs text-slate-400 tabular-nums">
                            Último código: {formatPairingCodeDisplay(host.lastCode)} · {host.lastConnectedAt}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            setCodeInput(formatPairingCodeDisplay(host.lastCode));
                            handleConnect(e, host.lastCode);
                          }}
                          className="rounded-lg bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500 hover:text-slate-950"
                        >
                          Reconectar
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveHost(host.id)}
                          aria-label={`Remover ${host.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/6 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <aside className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#131A26] p-6 lg:col-span-5">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-50">
                Sem PC Host ligado agora?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Você pode usar a aba &ldquo;Nuvem (PC Desligado)&rdquo; para abrir sua Steam no
                GeForce NOW ou testar o player do VortexPlay imediatamente.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMode('cloud')}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#1B2434] px-4 py-2.5 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-700"
            >
              <Cloud className="h-4 w-4 text-sky-400" aria-hidden="true" />
              Ir para Modo Nuvem
            </button>
          </aside>
        </div>
      )}

      {mode === 'wol' && (
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="space-y-5 rounded-2xl border border-white/10 bg-[#131A26] p-6 lg:col-span-7">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-50">
                Acordar PC sob demanda (Wake-on-LAN)
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Deixe o computador em suspensão ou desligado e ligue-o pela rede apenas quando for
                jogar. Depois da sessão, configure o desligamento automático.
              </p>
            </div>

            <form onSubmit={handleGenerateWol} className="space-y-4">
              <div>
                <label htmlFor="wol-mac-input" className="block text-sm font-medium text-slate-200">
                  Endereço MAC da placa de rede do PC
                </label>
                <input
                  id="wol-mac-input"
                  type="text"
                  value={macInput}
                  onChange={(e) => setMacInput(normalizeMacAddress(e.target.value))}
                  placeholder="Ex: AA:BB:CC:11:22:33"
                  className="mt-2 w-full rounded-lg border border-white/12 bg-[#0B0F17] px-3.5 py-2.5 font-mono text-sm text-slate-100 uppercase placeholder:font-sans placeholder:normal-case placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </div>

              {wolError && (
                <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">
                  {wolError}
                </p>
              )}

              <button
                type="submit"
                className="rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
              >
                Gerar Comando Wake-on-LAN
              </button>
            </form>

            {wolCommand && (
              <div className="space-y-3 rounded-xl border border-white/10 bg-[#0B0F17] p-4">
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-sm text-sky-300">{wolCommand}</code>
                  <button
                    type="button"
                    onClick={handleCopyWol}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#131A26] px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white"
                  >
                    {copiedCmd ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copiedCmd ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
                <p className="text-xs text-slate-400">
                  Use no painel do seu roteador, em um aplicativo WoL no celular ou via Tailscale /
                  Raspberry Pi na rede local.
                </p>
              </div>
            )}
          </div>

          <aside className="space-y-4 rounded-2xl border border-white/10 bg-[#131A26] p-6 lg:col-span-5">
            <h2 className="font-display text-lg font-semibold text-slate-50">
              Checklist para não gastar energia
            </h2>
            <ol className="space-y-3 text-sm text-slate-300">
              <li>
                <strong className="text-slate-100">1. Ative Wake-on-LAN na BIOS:</strong> habilite
                &ldquo;Power On By PCI-E&rdquo; e conecte o PC por cabo de rede.
              </li>
              <li>
                <strong className="text-slate-100">2. Suspensão automática no Windows:</strong>{' '}
                ajuste para suspender após 15 min sem atividade quando encerrar o jogo.
              </li>
              <li>
                <strong className="text-slate-100">3. Ou use Nuvem gratuita:</strong> para jogar
                100% sem ligar seu hardware, use a aba &ldquo;Nuvem (PC Desligado)&rdquo;.
              </li>
            </ol>
          </aside>
        </div>
      )}
    </div>
  );
}
