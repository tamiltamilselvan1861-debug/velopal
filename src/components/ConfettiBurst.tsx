import React, { useMemo } from 'react';
import { useVeloPal } from '../context/VeloPalContext';

interface ConfettiBurstProps {
  active: boolean;
}

const COLORS = ['#ff5fa2', '#8b5cf6', '#22d3ee', '#34d399', '#fbbf24', '#f472b6'];

export const ConfettiBurst: React.FC<ConfettiBurstProps> = ({ active }) => {
  const { reduceEffects } = useVeloPal();

  const pieces = useMemo(
    () =>
      Array.from({ length: 24 }, (_, idx) => {
        const angle = (idx / 24) * Math.PI * 2;
        const spread = 55 + ((idx * 37) % 90);
        const tx = Math.round(Math.cos(angle) * spread);
        const ty = Math.round(Math.sin(angle) * spread - 40);
        const rot = ((idx * 73) % 360) - 180;
        const delay = (idx % 6) * 0.04;
        const color = COLORS[idx % COLORS.length];
        const size = idx % 3 === 0 ? 10 : 7;
        return { id: idx, tx, ty, rot, delay, color, size };
      }),
    [],
  );

  if (!active || reduceEffects) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden z-40 flex items-center justify-center"
    >
      {pieces.map((p) => (
        <span
          key={p.id}
          className="vp-confetti-piece absolute rounded-sm"
          style={
            {
              width: `${p.size}px`,
              height: `${p.size * 0.55}px`,
              backgroundColor: p.color,
              animationDelay: `${p.delay}s`,
              '--vp-tx': `${p.tx}px`,
              '--vp-ty': `${p.ty}px`,
              '--vp-rot': `${p.rot}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};
