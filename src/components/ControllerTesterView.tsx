import { useEffect, useState } from 'react';
import { Gamepad2, Keyboard } from 'lucide-react';
import { VirtualGamepad, VirtualInputEvent } from './VirtualGamepad';

interface GamepadSnapshot {
  index: number;
  id: string;
  axes: number[];
  pressedButtons: number[];
}

export function ControllerTesterView() {
  const [gamepads, setGamepads] = useState<GamepadSnapshot[]>([]);
  const [activeKeys, setActiveKeys] = useState<string[]>([]);
  const [lastVirtualAction, setLastVirtualAction] = useState<string>('Nenhuma entrada recente');

  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof navigator.getGamepads !== 'function') return;
      const detected = Array.from(navigator.getGamepads())
        .filter((gp): gp is Gamepad => Boolean(gp))
        .map((gp) => ({
          index: gp.index,
          id: gp.id,
          axes: gp.axes.slice(0, 4).map((v) => Number(v.toFixed(2))),
          pressedButtons: gp.buttons
            .map((b, idx) => (b.pressed ? idx : -1))
            .filter((idx) => idx >= 0),
        }));
      setGamepads(detected);
    }, 60);

    const onKeyDown = (e: KeyboardEvent) => {
      setActiveKeys((prev) => (prev.includes(e.code) ? prev : [...prev, e.code]));
    };
    const onKeyUp = (e: KeyboardEvent) => {
      setActiveKeys((prev) => prev.filter((k) => k !== e.code));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      clearInterval(interval);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const handleVirtualInput = (event: VirtualInputEvent) => {
    setLastVirtualAction(`${event.code} (${event.pressed ? 'pressionado' : 'solto'})`);
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-8 px-4 py-8 sm:px-6 lg:px-10">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-50 sm:text-3xl">
          Controles e Entrada do Navegador
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-400">
          Verifique seu controle Xbox, DualSense ou Switch conectado via USB/Bluetooth e teste o
          layout virtual antes de iniciar um jogo da Steam.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Hardware Gamepad Detector */}
        <section className="rounded-2xl border border-white/10 bg-[#131A26] p-6">
          <div className="flex items-center gap-2.5">
            <Gamepad2 className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-slate-50">
              Controles Físicos Detectados
            </h2>
          </div>

          {gamepads.length === 0 ? (
            <div className="mt-4 rounded-xl border border-white/8 bg-[#0B0F17] p-5 text-sm text-slate-400">
              Nenhum controle físico detectado ainda. Conecte um controle via USB ou Bluetooth e
              pressione qualquer botão para ativar a leitura do navegador.
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {gamepads.map((gp) => (
                <li
                  key={gp.index}
                  className="rounded-xl border border-white/10 bg-[#0B0F17] p-4 space-y-2"
                >
                  <p className="text-sm font-semibold text-slate-100">{gp.id}</p>
                  <p className="font-mono text-xs text-slate-400 tabular-nums">
                    Analógicos: [{gp.axes.join(', ')}]
                  </p>
                  <p className="font-mono text-xs text-sky-300 tabular-nums">
                    Botões ativos:{' '}
                    {gp.pressedButtons.length > 0 ? gp.pressedButtons.join(', ') : 'Nenhum'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Keyboard Monitor */}
        <section className="rounded-2xl border border-white/10 bg-[#131A26] p-6">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-slate-50">
              Teste de Teclado em Tempo Real
            </h2>
          </div>
          <p className="mt-2 text-sm text-slate-400">
            Pressione qualquer tecla (WASD, Espaço, Shift) para confirmar captura de baixa latência.
          </p>

          <div className="mt-4 min-h-24 rounded-xl border border-white/8 bg-[#0B0F17] p-4">
            {activeKeys.length === 0 ? (
              <span className="text-sm text-slate-500">Aguardando teclas pressionadas...</span>
            ) : (
              <div className="flex flex-wrap gap-2">
                {activeKeys.map((code) => (
                  <span
                    key={code}
                    className="rounded-md border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-sky-200"
                  >
                    {code}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Virtual Touch Gamepad Preview */}
      <section className="rounded-2xl border border-white/10 bg-[#131A26] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-50">
              Prévia do Controle Touch na Tela
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Disponível dentro de qualquer sessão de stream para jogar pelo celular ou tablet.
            </p>
          </div>
          <span className="font-mono text-xs text-sky-300 tabular-nums">{lastVirtualAction}</span>
        </div>

        <div className="mt-6 rounded-xl border border-white/8 bg-[#090D16] pt-8">
          <VirtualGamepad onInput={handleVirtualInput} compact />
        </div>
      </section>
    </div>
  );
}
