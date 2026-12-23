import React from 'react';

interface GlassSkeletonGridProps {
  count?: number;
  className?: string;
}

export const GlassSkeletonGrid: React.FC<GlassSkeletonGridProps> = ({
  count = 6,
  className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4',
}) => {
  return (
    <div className={className} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="vp-glass rounded-[28px] p-4 space-y-3 overflow-hidden"
        >
          <div className="flex items-center gap-3">
            <div className="vp-skeleton h-14 w-14 rounded-2xl shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="vp-skeleton h-4 w-2/3 rounded-full" />
              <div className="vp-skeleton h-3 w-1/2 rounded-full" />
            </div>
          </div>
          <div className="vp-skeleton h-3 w-full rounded-full" />
          <div className="vp-skeleton h-3 w-4/5 rounded-full" />
          <div className="flex items-center justify-between pt-2">
            <div className="vp-skeleton h-6 w-20 rounded-full" />
            <div className="vp-skeleton h-9 w-24 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
};
