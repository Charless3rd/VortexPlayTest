import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';

export interface VirtualInputEvent {
  type: 'key';
  code: string;
  key: string;
  pressed: boolean;
}

interface VirtualGamepadProps {
  onInput: (event: VirtualInputEvent) => void;
  compact?: boolean;
}

interface PadButtonConfig {
  label: string;
  code: string;
  key: string;
  accent?: string;
}

const ACTION_BUTTONS: PadButtonConfig[] = [
  { label: 'Y', code: 'KeyE', key: 'e', accent: 'text-amber-300 border-amber-400/35' },
  { label: 'X', code: 'KeyQ', key: 'q', accent: 'text-sky-300 border-sky-400/35' },
  { label: 'B', code: 'ShiftLeft', key: 'Shift', accent: 'text-rose-300 border-rose-400/35' },
  { label: 'A', code: 'Space', key: ' ', accent: 'text-emerald-300 border-emerald-400/35' },
];

export function VirtualGamepad({ onInput, compact = false }: VirtualGamepadProps) {
  const trigger = (code: string, key: string, pressed: boolean) => {
    onInput({ type: 'key', code, key, pressed });
  };

  const sizeClass = compact ? 'h-10 w-10 text-xs' : 'h-12 w-12 text-sm';

  return (
    <div
      className="pointer-events-none flex w-full items-end justify-between px-4 pb-4 sm:px-8 sm:pb-6"
      aria-label="Controle virtual na tela"
    >
      {/* D-Pad */}
      <div className="pointer-events-auto grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-[#0B0F17]/75 p-2.5 backdrop-blur-md">
        <div />
        <button
          type="button"
          aria-label="Direcional Cima"
          onPointerDown={() => trigger('ArrowUp', 'ArrowUp', true)}
          onPointerUp={() => trigger('ArrowUp', 'ArrowUp', false)}
          onPointerLeave={() => trigger('ArrowUp', 'ArrowUp', false)}
          className={`flex ${sizeClass} items-center justify-center rounded-lg border border-white/15 bg-slate-800/80 text-slate-100 active:bg-sky-500 active:text-slate-950`}
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
        <div />

        <button
          type="button"
          aria-label="Direcional Esquerda"
          onPointerDown={() => trigger('ArrowLeft', 'ArrowLeft', true)}
          onPointerUp={() => trigger('ArrowLeft', 'ArrowLeft', false)}
          onPointerLeave={() => trigger('ArrowLeft', 'ArrowLeft', false)}
          className={`flex ${sizeClass} items-center justify-center rounded-lg border border-white/15 bg-slate-800/80 text-slate-100 active:bg-sky-500 active:text-slate-950`}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="flex items-center justify-center">
          <div className="h-3 w-3 rounded-full bg-white/10" />
        </div>
        <button
          type="button"
          aria-label="Direcional Direita"
          onPointerDown={() => trigger('ArrowRight', 'ArrowRight', true)}
          onPointerUp={() => trigger('ArrowRight', 'ArrowRight', false)}
          onPointerLeave={() => trigger('ArrowRight', 'ArrowRight', false)}
          className={`flex ${sizeClass} items-center justify-center rounded-lg border border-white/15 bg-slate-800/80 text-slate-100 active:bg-sky-500 active:text-slate-950`}
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>

        <div />
        <button
          type="button"
          aria-label="Direcional Baixo"
          onPointerDown={() => trigger('ArrowDown', 'ArrowDown', true)}
          onPointerUp={() => trigger('ArrowDown', 'ArrowDown', false)}
          onPointerLeave={() => trigger('ArrowDown', 'ArrowDown', false)}
          className={`flex ${sizeClass} items-center justify-center rounded-lg border border-white/15 bg-slate-800/80 text-slate-100 active:bg-sky-500 active:text-slate-950`}
        >
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </button>
        <div />
      </div>

      {/* Shoulder + Face Buttons */}
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Botão L1"
            onPointerDown={() => trigger('KeyQ', 'q', true)}
            onPointerUp={() => trigger('KeyQ', 'q', false)}
            onPointerLeave={() => trigger('KeyQ', 'q', false)}
            className="rounded-lg border border-white/15 bg-[#0B0F17]/80 px-3.5 py-1.5 font-mono text-xs font-semibold text-slate-200 backdrop-blur-md active:bg-sky-500 active:text-slate-950"
          >
            LB
          </button>
          <button
            type="button"
            aria-label="Botão R1"
            onPointerDown={() => trigger('KeyE', 'e', true)}
            onPointerUp={() => trigger('KeyE', 'e', false)}
            onPointerLeave={() => trigger('KeyE', 'e', false)}
            className="rounded-lg border border-white/15 bg-[#0B0F17]/80 px-3.5 py-1.5 font-mono text-xs font-semibold text-slate-200 backdrop-blur-md active:bg-sky-500 active:text-slate-950"
          >
            RB
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-[#0B0F17]/75 p-2.5 backdrop-blur-md">
          <div />
          <button
            type="button"
            aria-label="Botão Y"
            onPointerDown={() => trigger(ACTION_BUTTONS[0].code, ACTION_BUTTONS[0].key, true)}
            onPointerUp={() => trigger(ACTION_BUTTONS[0].code, ACTION_BUTTONS[0].key, false)}
            onPointerLeave={() => trigger(ACTION_BUTTONS[0].code, ACTION_BUTTONS[0].key, false)}
            className={`flex ${sizeClass} items-center justify-center rounded-full border bg-slate-800/85 font-semibold active:bg-sky-500 active:text-slate-950 ${ACTION_BUTTONS[0].accent}`}
          >
            Y
          </button>
          <div />

          <button
            type="button"
            aria-label="Botão X"
            onPointerDown={() => trigger(ACTION_BUTTONS[1].code, ACTION_BUTTONS[1].key, true)}
            onPointerUp={() => trigger(ACTION_BUTTONS[1].code, ACTION_BUTTONS[1].key, false)}
            onPointerLeave={() => trigger(ACTION_BUTTONS[1].code, ACTION_BUTTONS[1].key, false)}
            className={`flex ${sizeClass} items-center justify-center rounded-full border bg-slate-800/85 font-semibold active:bg-sky-500 active:text-slate-950 ${ACTION_BUTTONS[1].accent}`}
          >
            X
          </button>
          <div />
          <button
            type="button"
            aria-label="Botão B"
            onPointerDown={() => trigger(ACTION_BUTTONS[2].code, ACTION_BUTTONS[2].key, true)}
            onPointerUp={() => trigger(ACTION_BUTTONS[2].code, ACTION_BUTTONS[2].key, false)}
            onPointerLeave={() => trigger(ACTION_BUTTONS[2].code, ACTION_BUTTONS[2].key, false)}
            className={`flex ${sizeClass} items-center justify-center rounded-full border bg-slate-800/85 font-semibold active:bg-sky-500 active:text-slate-950 ${ACTION_BUTTONS[2].accent}`}
          >
            B
          </button>

          <div />
          <button
            type="button"
            aria-label="Botão A (Ação / Pular)"
            onPointerDown={() => trigger(ACTION_BUTTONS[3].code, ACTION_BUTTONS[3].key, true)}
            onPointerUp={() => trigger(ACTION_BUTTONS[3].code, ACTION_BUTTONS[3].key, false)}
            onPointerLeave={() => trigger(ACTION_BUTTONS[3].code, ACTION_BUTTONS[3].key, false)}
            className={`flex ${sizeClass} items-center justify-center rounded-full border bg-slate-800/85 font-semibold active:bg-sky-500 active:text-slate-950 ${ACTION_BUTTONS[3].accent}`}
          >
            A
          </button>
          <div />
        </div>
      </div>
    </div>
  );
}
