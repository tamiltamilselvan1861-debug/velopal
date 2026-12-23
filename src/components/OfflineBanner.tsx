import React from 'react';
import { WifiSlash, CloudArrowUp } from '@phosphor-icons/react';
import { useVeloPal } from '../context/VeloPalContext';

export const OfflineBanner: React.FC = () => {
  const { isOnline, pendingOfflineCount } = useVeloPal();

  if (isOnline && pendingOfflineCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto w-full max-w-6xl px-4 pt-2"
    >
      <div
        className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs font-semibold backdrop-blur-xl border shadow-lg ${
          !isOnline
            ? 'bg-amber-500/20 border-amber-300/40 text-amber-100'
            : 'bg-cyan-500/20 border-cyan-300/40 text-cyan-100'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {!isOnline ? (
            <WifiSlash size={16} weight="duotone" className="shrink-0 text-amber-300" />
          ) : (
            <CloudArrowUp size={16} weight="duotone" className="shrink-0 text-cyan-300 animate-pulse" />
          )}
          <span className="truncate">
            {!isOnline
              ? "You're offline. Changes are saved safely and will sync when you're back."
              : `Back online! Syncing ${pendingOfflineCount} pending update${pendingOfflineCount === 1 ? '' : 's'}…`}
          </span>
        </div>
        {!isOnline && pendingOfflineCount > 0 && (
          <span className="shrink-0 rounded-full bg-amber-400/25 border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-bold text-amber-100">
            {pendingOfflineCount} queued
          </span>
        )}
      </div>
    </div>
  );
};
