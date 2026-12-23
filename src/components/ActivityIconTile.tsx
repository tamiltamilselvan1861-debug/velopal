import {
  AirplaneTilt,
  Coffee,
  Confetti,
  FilmStrip,
  Footprints,
  Sparkle,
  Translate,
} from '@phosphor-icons/react';

export interface ActivityVisual {
  label: string;
  tileBg: string;
  glow: string;
  cardTint: string;
  ringClass: string;
  Icon: typeof Coffee;
}

export const ACTIVITY_VISUALS: Record<string, ActivityVisual> = {
  Coffee: {
    label: 'Coffee',
    tileBg: 'from-[#FF8A3D] via-[#FF5E7E] to-[#FF4D8D]',
    glow: 'shadow-[#FF8A3D]/40',
    cardTint: 'glass-tint-orange',
    ringClass: 'border-[#FF8A3D]/45',
    Icon: Coffee,
  },
  Walks: {
    label: 'Walks',
    tileBg: 'from-[#2DE2A6] via-[#1DD3B0] to-[#4DB8FF]',
    glow: 'shadow-[#2DE2A6]/40',
    cardTint: 'glass-tint-mint',
    ringClass: 'border-[#2DE2A6]/45',
    Icon: Footprints,
  },
  Movies: {
    label: 'Movies',
    tileBg: 'from-[#7C5CFF] via-[#B44CFF] to-[#FF4D8D]',
    glow: 'shadow-[#7C5CFF]/40',
    cardTint: 'glass-tint-violet',
    ringClass: 'border-[#7C5CFF]/45',
    Icon: FilmStrip,
  },
  Events: {
    label: 'Events',
    tileBg: 'from-[#FF4D8D] via-[#FF6FA0] to-[#FFD93D]',
    glow: 'shadow-[#FF4D8D]/40',
    cardTint: 'glass-tint-pink',
    ringClass: 'border-[#FF4D8D]/45',
    Icon: Confetti,
  },
  Language: {
    label: 'Language',
    tileBg: 'from-[#4DB8FF] via-[#5E8BFF] to-[#7C5CFF]',
    glow: 'shadow-[#4DB8FF]/40',
    cardTint: 'glass-tint-sky',
    ringClass: 'border-[#4DB8FF]/45',
    Icon: Translate,
  },
  Travel: {
    label: 'Travel',
    tileBg: 'from-[#FFD93D] via-[#FFA63D] to-[#FF4D8D]',
    glow: 'shadow-[#FFD93D]/40',
    cardTint: 'glass-tint-yellow',
    ringClass: 'border-[#FFD93D]/45',
    Icon: AirplaneTilt,
  },
};

export function getActivityVisual(activity: string): ActivityVisual {
  return (
    ACTIVITY_VISUALS[activity] || {
      label: activity,
      tileBg: 'from-[#7C5CFF] to-[#FF4D8D]',
      glow: 'shadow-[#7C5CFF]/35',
      cardTint: 'glass-tint-violet',
      ringClass: 'border-[#7C5CFF]/40',
      Icon: Sparkle,
    }
  );
}

interface ActivityIconTileProps {
  activity: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const TILE_SIZES = {
  xs: { box: 'w-6 h-6 rounded-lg', icon: 'w-3.5 h-3.5' },
  sm: { box: 'w-8 h-8 rounded-xl', icon: 'w-4 h-4' },
  md: { box: 'w-11 h-11 rounded-2xl', icon: 'w-6 h-6' },
  lg: { box: 'w-14 h-14 rounded-[18px]', icon: 'w-7 h-7' },
};

export function ActivityIconTile({
  activity,
  size = 'sm',
  className = '',
}: ActivityIconTileProps) {
  const { tileBg, glow, Icon } = getActivityVisual(activity);
  const sz = TILE_SIZES[size];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 bg-gradient-to-br ${tileBg} border border-white/55 shadow-lg ${glow} text-white ${sz.box} ${className}`}
    >
      <Icon className={sz.icon} weight="duotone" />
    </span>
  );
}
