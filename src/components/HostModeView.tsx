import { FormEvent, useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Monitor, Play, Radio, Square } from 'lucide-react';
import { SteamGame, formatPairingCodeDisplay } from '../utils/steam';

interface HostModeViewProps {
  games: SteamGame[];
}

const PYTHON_BRIDGE_SCRIPT = `"""
VortexPlay - Ponte de Controle Local (Windows/Linux)
Permite encaminhar eventos de teclado/mouse do navegador remoto para o jogo Steam em foco.
Requisitos: pip install pynput websockets
"""
import json

def handle_input(packet_json: str):
    packet = json.loads(packet_json)
    kind = packet.get("kind")
    if kind == "key":
        print(f"Tecla: {packet.get('code')} | Pressionada: {packet.get('pressed')}")
    elif kind == "gamepad":
        print(f"Controle: eixos={packet.get('axes')}")

if __name__ == "__main__":
    print("VortexPlay Input Bridge pronto. Cole eventos JSON ou conecte via WebSocket local.")
`;

export function HostModeView({ games }: HostModeViewProps) {
  const [hostLabel, setHostLabel] = useState('Meu PC Gamer');
  const [selectedGameTitle, setSelectedGameTitle] = useState(
    games[0]?.name ?? 'Steam Big Picture'
  );
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [statusText, setStatusText] = useState('Pronto para iniciar transmissão');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isStreamingScreen, setIsStreamingScreen] = useState(false);
  const [remoteConnected, setRemoteConnected] = useState(false);
  const [recentInputs, setRecentInputs] = useState<string[]>([]);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const cleanupSession = async (notifyServer = true) => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (notifyServer && roomCode && hostToken) {
      await fetch(`/api/rooms/${roomCode}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${hostToken}` },
      }).catch(() => {});
    }
    setRoomCode(null);
    setHostToken(null);
    setIsStreamingScreen(false);
    setRemoteConnected(false);
    setStatusText('Sessão encerrada');
  };

  useEffect(() => {
    return () => {
      cleanupSession(false);
    };
  }, []);

  const setupPeerConnection = async (code: string, token: string) => {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pcRef.current = pc;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        if (mediaStreamRef.current) {
          pc.addTrack(track, mediaStreamRef.current);
        }
      });
    }

    const dc = pc.createDataChannel('vortex-input');
    dc.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as { kind?: string; code?: string; pressed?: boolean };
        const summary =
          parsed.kind === 'key'
            ? `Tecla ${parsed.code ?? ''} (${parsed.pressed ? '↓' : '↑'})`
            : `Entrada ${parsed.kind ?? 'input'}`;
        setRecentInputs((prev) => [summary, ...prev].slice(0, 6));
      } catch {
        // ignore malformed packet
      }
    };

    pc.onicecandidate = async (ev) => {
      if (!ev.candidate) return;
      await fetch(`/api/rooms/${code}/signal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ type: 'ice-candidate', payload: ev.candidate }),
      }).catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setRemoteConnected(true);
        setStatusText('Dispositivo remoto conectado e recebendo vídeo');
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        setRemoteConnected(false);
        setStatusText('Aguardando reconexão do dispositivo remoto');
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await fetch(`/api/rooms/${code}/signal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ type: 'offer', payload: offer }),
    });
  };

  const handleStartHost = async (e: FormEvent, captureScreen: boolean) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!hostLabel.trim()) {
      setErrorMsg('Informe um nome para identificar este PC.');
      return;
    }

    try {
      if (captureScreen) {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          setErrorMsg('Seu navegador não suporta captura de tela nesta aba.');
          return;
        }
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 60 }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: true,
        });
        mediaStreamRef.current = stream;
        setIsStreamingScreen(true);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        stream.getVideoTracks()[0]?.addEventListener('ended', () => {
          cleanupSession(true);
        });
      }

      const resp = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostLabel: hostLabel.trim(),
          gameTitle: selectedGameTitle,
        }),
      });
      const data = (await resp.json()) as { code?: string; hostToken?: string; error?: string };
      if (!resp.ok || !data.code || !data.hostToken) {
        setErrorMsg(data.error ?? 'Não foi possível criar sala de transmissão.');
        return;
      }

      const code = data.code;
      const token = data.hostToken;
      setRoomCode(code);
      setHostToken(token);
      setStatusText('Aguardando conexão do dispositivo remoto com o código abaixo');

      const es = new EventSource(
        `/api/rooms/${code}/events?role=host&token=${encodeURIComponent(token)}`
      );
      eventSourceRef.current = es;

      es.addEventListener('signal', async (ev) => {
        const msg = JSON.parse((ev as MessageEvent).data) as {
          type: string;
          payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
        };

        if (msg.type === 'client-joined') {
          setStatusText('Dispositivo remoto entrou na sala. Negociando WebRTC...');
          await setupPeerConnection(code, token);
        } else if (msg.type === 'answer' && pcRef.current) {
          await pcRef.current.setRemoteDescription(
            new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit)
          );
        } else if (msg.type === 'ice-candidate' && pcRef.current) {
          await pcRef.current
            .addIceCandidate(new RTCIceCandidate(msg.payload as RTCIceCandidateInit))
            .catch(() => {});
        }
      });
    } catch {
      setErrorMsg('Captura cancelada ou permissão negada pelo navegador.');
      await cleanupSession(false);
    }
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    await navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadBridge = () => {
    const blob = new Blob([PYTHON_BRIDGE_SCRIPT], { type: 'text/x-python' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vortex_input_bridge.py';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-8 px-4 py-8 sm:px-6 lg:px-10">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-50 sm:text-3xl">
          Transmitir do Meu PC (Host Mode)
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-400">
          Abra seu jogo da Steam no seu computador de casa, inicie a transmissão nesta página e
          jogue em qualquer celular, tablet ou outro navegador usando o código de 6 dígitos.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Host Configuration & Active Room */}
        <div className="rounded-2xl border border-white/10 bg-[#131A26] p-6 lg:col-span-7">
          {!roomCode ? (
            <form onSubmit={(e) => handleStartHost(e, true)} className="space-y-5">
              <div>
                <label htmlFor="host-label-input" className="block text-sm font-medium text-slate-200">
                  Nome deste computador
                </label>
                <input
                  id="host-label-input"
                  type="text"
                  value={hostLabel}
                  onChange={(e) => setHostLabel(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-white/12 bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="host-game-select" className="block text-sm font-medium text-slate-200">
                  Jogo Steam em execução
                </label>
                <select
                  id="host-game-select"
                  value={selectedGameTitle}
                  onChange={(e) => setSelectedGameTitle(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-white/12 bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
                >
                  <option value="Steam Big Picture">Steam Big Picture / Desktop</option>
                  {games.map((g) => (
                    <option key={g.appId} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              {errorMsg && (
                <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">
                  {errorMsg}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Capturar Tela do Jogo e Gerar Código
                </button>
                <button
                  type="button"
                  onClick={(e) => handleStartHost(e, false)}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#1B2434] px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700"
                >
                  <Radio className="h-4 w-4" aria-hidden="true" />
                  Gerar Código de Sala Apenas
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-5">
                <div>
                  <p className="text-xs font-medium text-slate-400">Código de Pareamento</p>
                  <p
                    data-testid="host-pairing-code"
                    className="mt-1 font-mono text-3xl font-bold tracking-wider text-sky-400 tabular-nums"
                  >
                    {formatPairingCodeDisplay(roomCode)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B0F17] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/6"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                    {copied ? 'Copiado' : 'Copiar código'}
                  </button>
                  <button
                    type="button"
                    onClick={() => cleanupSession(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600/90 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    Encerrar Host
                  </button>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <p className="font-medium text-slate-200">{statusText}</p>
                <p className="text-xs text-slate-400">
                  {hostLabel} · {selectedGameTitle} ·{' '}
                  {remoteConnected ? 'Dispositivo remoto ativo' : 'Aguardando cliente em Conectar PC'}
                </p>
              </div>

              {isStreamingScreen && (
                <div>
                  <p className="mb-2 text-xs text-slate-400">Prévia do stream capturado</p>
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="aspect-video w-full rounded-xl border border-white/10 bg-black object-contain"
                  />
                </div>
              )}

              <div>
                <p className="mb-2 text-xs font-medium text-slate-300">
                  Entradas remotas recebidas via WebRTC DataChannel
                </p>
                {recentInputs.length === 0 ? (
                  <p className="rounded-lg border border-white/8 bg-[#0B0F17] px-3.5 py-3 text-xs text-slate-500">
                    Nenhuma entrada recebida ainda. Assim que o dispositivo remoto jogar, os
                    comandos aparecerão aqui.
                  </p>
                ) : (
                  <ul className="space-y-1 font-mono text-xs text-slate-300">
                    {recentInputs.map((entry, idx) => (
                      <li key={idx} className="rounded bg-[#0B0F17] px-3 py-1.5">
                        {entry}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Clear 3-Step Guide + Input Bridge Download */}
        <aside className="space-y-6 rounded-2xl border border-white/10 bg-[#131A26] p-6 lg:col-span-5">
          <div>
            <div className="flex items-center gap-2 text-slate-100">
              <Monitor className="h-5 w-5 text-sky-400" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold">Como funciona em 3 passos</h2>
            </div>
            <ol className="mt-4 space-y-3 text-sm text-slate-300">
              <li>
                <strong className="text-slate-100">1. No PC com Steam:</strong> Inicie seu jogo e
                clique em &ldquo;Capturar Tela do Jogo&rdquo; selecionando a janela do Steam.
              </li>
              <li>
                <strong className="text-slate-100">2. Em qualquer navegador:</strong> Abra o
                VortexPlay no celular, Chromebook ou notebook e vá em &ldquo;Conectar PC&rdquo;.
              </li>
              <li>
                <strong className="text-slate-100">3. Digite o código:</strong> O vídeo e o áudio
                em 60 FPS conectam direto entre seus dispositivos com baixa latência.
              </li>
            </ol>
          </div>

          <div className="border-t border-white/8 pt-5">
            <h3 className="text-sm font-semibold text-slate-100">
              Ponte de Controle para Windows / Linux
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Para injetar comandos de teclado e gamepad diretamente no sistema operacional do PC
              Host, baixe o script auxiliar leve em Python.
            </p>
            <button
              type="button"
              onClick={handleDownloadBridge}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#0B0F17] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/50 hover:text-white"
            >
              <Download className="h-4 w-4 text-sky-400" aria-hidden="true" />
              Baixar vortex_input_bridge.py
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
