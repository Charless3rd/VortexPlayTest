import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Gamepad2,
  Maximize2,
  Minimize2,
  MousePointer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  STREAM_PRESETS,
  SteamGame,
  StreamPresetId,
  buildSteamRunUri,
  getPresetById,
} from '../utils/steam';
import { VirtualGamepad, VirtualInputEvent } from './VirtualGamepad';

export interface RemoteInputPacket {
  kind: 'key' | 'mouse-move' | 'mouse-button' | 'wheel' | 'gamepad';
  code?: string;
  key?: string;
  pressed?: boolean;
  dx?: number;
  dy?: number;
  button?: number;
  deltaY?: number;
  axes?: number[];
  buttons?: boolean[];
}

interface StreamPlayerProps {
  game: SteamGame;
  remoteStream: MediaStream | null;
  dataChannel: RTCDataChannel | null;
  peerConnection: RTCPeerConnection | null;
  presetId: StreamPresetId;
  onChangePreset: (id: StreamPresetId) => void;
  onConnectPc?: () => void;
  onExit: () => void;
}

export function StreamPlayer({
  game,
  remoteStream,
  dataChannel,
  peerConnection,
  presetId,
  onChangePreset,
  onConnectPc,
  onExit,
}: StreamPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [showTouchPad, setShowTouchPad] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [fps, setFps] = useState(60);
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [connectedGamepads, setConnectedGamepads] = useState(0);
  const [score, setScore] = useState(0);

  const keysRef = useRef<Set<string>>(new Set());
  const preset = getPresetById(presetId);

  const sendRemoteInput = useCallback(
    (packet: RemoteInputPacket) => {
      if (dataChannel && dataChannel.readyState === 'open') {
        try {
          dataChannel.send(JSON.stringify(packet));
        } catch {
          // ignore transient buffer errors
        }
      }
    },
    [dataChannel]
  );

  // Attach WebRTC MediaStream to video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (remoteStream) {
      video.srcObject = remoteStream;
      video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [remoteStream]);

  // Monitor WebRTC stats (RTT) when connected to a Host PC
  useEffect(() => {
    if (!peerConnection) {
      setRttMs(null);
      return;
    }
    const interval = setInterval(async () => {
      try {
        const stats = await peerConnection.getStats();
        stats.forEach((report) => {
          if (report.type === 'candidate-pair' && report.state === 'succeeded') {
            if (typeof report.currentRoundTripTime === 'number') {
              setRttMs(Math.round(report.currentRoundTripTime * 1000));
            }
          }
        });
      } catch {
        // ignore closed peer stats
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [peerConnection]);

  // Pointer lock & Fullscreen listeners
  useEffect(() => {
    const onPointerLockChange = () => {
      setPointerLocked(document.pointerLockElement === containerRef.current);
    };
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  // Keyboard & Gamepad capture
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pointerLocked) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      keysRef.current.add(e.code);
      sendRemoteInput({ kind: 'key', code: e.code, key: e.key, pressed: true });
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      sendRemoteInput({ kind: 'key', code: e.code, key: e.key, pressed: false });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [pointerLocked, sendRemoteInput]);

  // Poll physical USB / Bluetooth gamepads at 30Hz
  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof navigator.getGamepads !== 'function') return;
      const pads = Array.from(navigator.getGamepads()).filter(Boolean) as Gamepad[];
      setConnectedGamepads(pads.length);
      const primary = pads[0];
      if (!primary) return;

      // Map D-Pad / left stick to virtual arrow keys for local playable stream
      const axisX = primary.axes[0] ?? 0;
      const axisY = primary.axes[1] ?? 0;
      const setKey = (code: string, active: boolean) => {
        if (active) keysRef.current.add(code);
        else keysRef.current.delete(code);
      };
      setKey('GamepadLeft', axisX < -0.35 || primary.buttons[14]?.pressed);
      setKey('GamepadRight', axisX > 0.35 || primary.buttons[15]?.pressed);
      setKey('GamepadUp', axisY < -0.35 || primary.buttons[12]?.pressed);
      setKey('GamepadDown', axisY > 0.35 || primary.buttons[13]?.pressed);
      setKey('GamepadAction', Boolean(primary.buttons[0]?.pressed));

      sendRemoteInput({
        kind: 'gamepad',
        axes: primary.axes.slice(0, 4).map((v) => Number(v.toFixed(2))),
        buttons: primary.buttons.slice(0, 16).map((b) => b.pressed),
      });
    }, 33);
    return () => clearInterval(interval);
  }, [sendRemoteInput]);

  // Interactive 60fps playable canvas when no external WebRTC stream is attached
  useEffect(() => {
    if (remoteStream) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let frameCount = 0;
    let fpsTimer = lastTime;

    const mode = game.arcadeMode ?? 'spaceship';
    const player = { x: 480, y: mode === 'drift' ? 420 : 280, vx: 0, vy: 0, cooldown: 0 };
    const targets: Array<{ x: number; y: number; r: number; speed: number; hue: string }> = [];
    const shots: Array<{ x: number; y: number }> = [];

    for (let i = 0; i < 7; i++) {
      targets.push({
        x: 120 + ((i * 137) % 720),
        y: 60 + ((i * 83) % 340),
        r: 14 + (i % 3) * 4,
        speed: 65 + (i % 4) * 25,
        hue: i % 2 === 0 ? '#38BDF8' : '#F59E0B',
      });
    }

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      frameCount++;

      if (now - fpsTimer >= 500) {
        setFps(Math.round((frameCount * 1000) / (now - fpsTimer)));
        frameCount = 0;
        fpsTimer = now;
      }

      const keys = keysRef.current;
      const moveSpeed = 310;
      const left = keys.has('ArrowLeft') || keys.has('KeyA') || keys.has('GamepadLeft');
      const right = keys.has('ArrowRight') || keys.has('KeyD') || keys.has('GamepadRight');
      const up = keys.has('ArrowUp') || keys.has('KeyW') || keys.has('GamepadUp');
      const down = keys.has('ArrowDown') || keys.has('KeyS') || keys.has('GamepadDown');
      const action = keys.has('Space') || keys.has('KeyE') || keys.has('GamepadAction');

      player.vx = (right ? 1 : 0) - (left ? 1 : 0);
      player.vy = (down ? 1 : 0) - (up ? 1 : 0);
      player.x = Math.max(36, Math.min(924, player.x + player.vx * moveSpeed * dt));
      player.y = Math.max(40, Math.min(500, player.y + player.vy * moveSpeed * dt));

      player.cooldown = Math.max(0, player.cooldown - dt);
      if (action && player.cooldown <= 0) {
        shots.push({ x: player.x, y: player.y - 18 });
        player.cooldown = 0.16;
      }

      // Update shots
      for (let i = shots.length - 1; i >= 0; i--) {
        shots[i].y -= 540 * dt;
        if (shots[i].y < -10) shots.splice(i, 1);
      }

      // Update targets
      for (const t of targets) {
        if (mode === 'drift') {
          t.y += t.speed * 1.4 * dt;
          if (t.y > 560) {
            t.y = -20;
            t.x = 120 + Math.random() * 720;
          }
        } else {
          t.x += Math.sin(now * 0.0014 + t.y) * t.speed * dt;
          t.y += Math.cos(now * 0.001 + t.x * 0.01) * (t.speed * 0.35) * dt;
          t.x = Math.max(40, Math.min(920, t.x));
          t.y = Math.max(45, Math.min(460, t.y));
        }

        // Check hit with shots or player collect
        for (let sIdx = shots.length - 1; sIdx >= 0; sIdx--) {
          const dx = shots[sIdx].x - t.x;
          const dy = shots[sIdx].y - t.y;
          if (dx * dx + dy * dy < (t.r + 6) * (t.r + 6)) {
            shots.splice(sIdx, 1);
            t.x = 90 + Math.random() * 780;
            t.y = mode === 'drift' ? -20 : 60 + Math.random() * 240;
            setScore((prev) => prev + 100);
            break;
          }
        }
      }

      // Draw viewport
      ctx.fillStyle = '#090D16';
      ctx.fillRect(0, 0, 960, 540);

      // Perspective grid / road
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.lineWidth = 1;
      const offset = (now * 0.06) % 48;
      if (mode === 'drift') {
        ctx.fillStyle = '#111827';
        ctx.fillRect(180, 0, 600, 540);
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
        ctx.setLineDash([28, 28]);
        ctx.lineDashOffset = -offset * 2;
        ctx.beginPath();
        ctx.moveTo(480, 0);
        ctx.lineTo(480, 540);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        for (let x = 0; x <= 960; x += 48) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, 540);
          ctx.stroke();
        }
        for (let y = offset; y <= 540; y += 48) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(960, y);
          ctx.stroke();
        }
      }

      // Targets
      for (const t of targets) {
        ctx.fillStyle = t.hue;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Projectiles
      ctx.fillStyle = '#7DD3FC';
      for (const s of shots) {
        ctx.fillRect(s.x - 2, s.y - 10, 4, 14);
      }

      // Player avatar
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      if (mode === 'drift') {
        ctx.roundRect(-16, -26, 32, 52, 6);
      } else {
        ctx.moveTo(0, -20);
        ctx.lineTo(16, 16);
        ctx.lineTo(0, 9);
        ctx.lineTo(-16, 16);
        ctx.closePath();
      }
      ctx.fill();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [game.arcadeMode, remoteStream]);

  const handleVirtualInput = (event: VirtualInputEvent) => {
    if (event.pressed) {
      keysRef.current.add(event.code);
    } else {
      keysRef.current.delete(event.code);
    }
    sendRemoteInput({
      kind: 'key',
      code: event.code,
      key: event.key,
      pressed: event.pressed,
    });
  };

  const togglePointerLock = () => {
    if (document.pointerLockElement === containerRef.current) {
      document.exitPointerLock();
    } else {
      containerRef.current?.requestPointerLock?.();
    }
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await containerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      await document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <section
      ref={containerRef}
      data-testid="stream-player"
      onMouseMove={(e) => {
        if (pointerLocked) {
          sendRemoteInput({ kind: 'mouse-move', dx: e.movementX, dy: e.movementY });
        }
      }}
      onMouseDown={(e) => {
        if (pointerLocked) {
          sendRemoteInput({ kind: 'mouse-button', button: e.button, pressed: true });
        }
      }}
      onMouseUp={(e) => {
        if (pointerLocked) {
          sendRemoteInput({ kind: 'mouse-button', button: e.button, pressed: false });
        }
      }}
      className="relative flex min-h-[calc(100vh-64px)] flex-col bg-[#05070C]"
    >
      {/* Top Player Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0B0F17]/95 px-4 py-2.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="font-display truncate text-base font-semibold text-slate-50 sm:text-lg">
            {game.name}
          </h1>
          <span className="hidden text-xs text-slate-300 sm:inline">
            {remoteStream ? 'Stream WebRTC do seu PC' : 'Modo Teste Interativo no Navegador'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!remoteStream && onConnectPc && (
            <button
              type="button"
              onClick={onConnectPc}
              className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500 hover:text-slate-950"
            >
              Conectar PC Real
            </button>
          )}
          <label htmlFor="player-quality-select" className="sr-only">
            Qualidade do stream
          </label>
          <select
            id="player-quality-select"
            value={presetId}
            onChange={(e) => onChangePreset(e.target.value as StreamPresetId)}
            className="rounded-lg border border-white/12 bg-[#131A26] px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-400 focus:outline-none"
          >
            {STREAM_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.resolution} · {p.fps} FPS
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowTouchPad((v) => !v)}
            aria-pressed={showTouchPad}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              showTouchPad
                ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                : 'border-white/12 bg-[#131A26] text-slate-300 hover:text-white'
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
            Controle na Tela
          </button>

          <button
            type="button"
            onClick={togglePointerLock}
            aria-pressed={pointerLocked}
            className={`hidden items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors sm:inline-flex ${
              pointerLocked
                ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                : 'border-white/12 bg-[#131A26] text-slate-300 hover:text-white'
            }`}
          >
            <MousePointer className="h-3.5 w-3.5" aria-hidden="true" />
            {pointerLocked ? 'Soltar Mouse (ESC)' : 'Capturar Mouse'}
          </button>

          {remoteStream && (
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Ativar áudio' : 'Silenciar áudio'}
              className="rounded-lg border border-white/12 bg-[#131A26] p-1.5 text-slate-300 hover:text-white"
            >
              {muted ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          <a
            href={buildSteamRunUri(game.appId)}
            className="hidden items-center gap-1.5 rounded-lg border border-white/12 bg-[#131A26] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white lg:inline-flex"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Abrir Steam Local
          </a>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Sair da tela cheia' : 'Entrar em tela cheia'}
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-500"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Encerrar Stream
          </button>
        </div>
      </div>

      {/* Main Video / Canvas Surface */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
        {remoteStream ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={muted}
            className="h-full max-h-[82vh] w-full object-contain"
          />
        ) : (
          <div className="relative flex w-full max-w-5xl flex-col items-center p-3 sm:p-6">
            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              data-testid="interactive-stream-canvas"
              className="aspect-video w-full rounded-xl border border-white/12 bg-[#090D16] shadow-2xl"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-4 self-stretch text-xs text-slate-400">
              <span>
                Use WASD ou Setas para mover · Espaço para disparar · Ou ative o Controle na Tela
              </span>
              <span className="font-mono text-slate-200 tabular-nums">
                Pontuação de teste: {score}
              </span>
            </div>
          </div>
        )}

        {/* Virtual Touch Gamepad Overlay */}
        {showTouchPad && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
            <VirtualGamepad onInput={handleVirtualInput} />
          </div>
        )}
      </div>

      {/* Real stream session summary bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/8 bg-[#0B0F17] px-4 py-2 text-xs text-slate-300 sm:px-6">
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
          <span>{preset.resolution}</span>
          <span aria-hidden="true">·</span>
          <span>{fps} FPS</span>
          <span aria-hidden="true">·</span>
          <span>Máx {preset.maxBitrateMbps} Mbps</span>
          {rttMs !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span>RTT {rttMs} ms</span>
            </>
          )}
        </div>
        <div>
          {connectedGamepads > 0
            ? `${connectedGamepads} controle(s) físico(s) ativo(s)`
            : 'Teclado / mouse / toque prontos'}
        </div>
      </div>
    </section>
  );
}
