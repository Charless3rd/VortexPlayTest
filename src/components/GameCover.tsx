import { useState } from 'react';
import { Gamepad2 } from 'lucide-react';

interface GameCoverProps {
  src: string;
  alt: string;
  title: string;
  className?: string;
}

export function GameCover({ src, alt, title, className = '' }: GameCoverProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#162032] via-[#101724] to-[#0B0F17] p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(148,163,184,0.35) 1px, transparent 0)',
            backgroundSize: '20px 20px',
          }}
        />
        <Gamepad2 className="relative mb-2 h-8 w-8 text-sky-400/80" aria-hidden="true" />
        <span className="relative line-clamp-2 text-xs font-semibold text-slate-200">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
