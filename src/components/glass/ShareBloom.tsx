import { AnimatePresence, motion } from 'framer-motion';
import { Check, Link2, MessageCircle, Share2, Smartphone, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DropletBurst, SPRING_BOUNCE, triggerHaptic, useLiquidEffects } from './glassMotion';

export interface ShareBloomProps {
  title: string;
  text: string;
  url: string;
  label?: string;
  className?: string;
  size?: 'sm' | 'md';
  onShared?: (channel: 'whatsapp' | 'sms' | 'copy' | 'more') => void;
}

const ARC_POSITIONS = [
  { x: -72, y: -56 },
  { x: -24, y: -76 },
  { x: 24, y: -76 },
  { x: 72, y: -56 },
];

export function ShareBloom({
  title,
  text,
  url,
  label = 'Share',
  className = '',
  size = 'md',
  onShared,
}: ShareBloomProps) {
  const { reducedMotion } = useLiquidEffects();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const timerRef = useRef<number | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const markSent = (channel: 'whatsapp' | 'sms' | 'copy' | 'more') => {
    triggerHaptic(12);
    setOpen(false);
    setSent(true);
    onShared?.(channel);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setSent(false), 2000);
  };

  const fullMessage = `${text}\n${url}`;

  const handleChannel = async (channel: 'whatsapp' | 'sms' | 'copy' | 'more') => {
    if (channel === 'whatsapp') {
      const link = `https://wa.me/?text=${encodeURIComponent(fullMessage)}`;
      const a = document.createElement('a');
      a.href = link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      markSent('whatsapp');
      return;
    }
    if (channel === 'sms') {
      const link = `sms:?&body=${encodeURIComponent(fullMessage)}`;
      const a = document.createElement('a');
      a.href = link;
      a.click();
      markSent('sms');
      return;
    }
    if (channel === 'copy') {
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        // fallback ignored
      }
      markSent('copy');
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url });
        markSent('more');
        return;
      } catch {
        // user cancelled or unavailable
      }
    }
    try {
      await navigator.clipboard.writeText(fullMessage);
    } catch {
      // ignore
    }
    markSent('more');
  };

  const orbs = [
    {
      id: 'whatsapp' as const,
      label: 'Share on WhatsApp',
      icon: <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-300" />,
      bg: 'hover:bg-emerald-500/20',
    },
    {
      id: 'sms' as const,
      label: 'Share via SMS',
      icon: <Smartphone className="w-4 h-4 text-sky-600 dark:text-sky-300" />,
      bg: 'hover:bg-sky-500/20',
    },
    {
      id: 'copy' as const,
      label: 'Copy link',
      icon: <Link2 className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />,
      bg: 'hover:bg-indigo-500/20',
    },
    {
      id: 'more' as const,
      label: 'More share options',
      icon: <Share2 className="w-4 h-4 text-violet-600 dark:text-violet-300" />,
      bg: 'hover:bg-violet-500/20',
    },
  ];

  const sizeClass =
    size === 'sm' ? 'min-h-[44px] px-3.5 text-xs gap-1.5' : 'min-h-[44px] px-4 text-sm gap-2';

  return (
    <div ref={wrapRef} className={`relative inline-flex items-center justify-center ${className}`}>
      {/* Arcing glass orbs */}
      <AnimatePresence>
        {open && (
          <div className="absolute left-1/2 top-1/2 pointer-events-none z-40">
            {orbs.map((orb, idx) => {
              const pos = ARC_POSITIONS[idx];
              return (
                <motion.button
                  key={orb.id}
                  type="button"
                  aria-label={orb.label}
                  title={orb.label}
                  onClick={() => handleChannel(orb.id)}
                  initial={reducedMotion ? { opacity: 0 } : { x: 0, y: 0, scale: 0.25, opacity: 0 }}
                  animate={
                    reducedMotion
                      ? { x: pos.x, y: pos.y, opacity: 1 }
                      : { x: pos.x, y: pos.y, scale: 1, opacity: 1 }
                  }
                  exit={reducedMotion ? { opacity: 0 } : { x: 0, y: 0, scale: 0.2, opacity: 0 }}
                  transition={{ ...SPRING_BOUNCE, delay: reducedMotion ? 0 : idx * 0.04 }}
                  className={`pointer-events-auto absolute -ml-[22px] -mt-[22px] w-11 h-11 rounded-full glass-panel-strong border border-white/70 dark:border-white/25 shadow-xl flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF] ${orb.bg}`}
                >
                  {orb.icon}
                </motion.button>
              );
            })}
          </div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        onClick={() => {
          triggerHaptic(8);
          setOpen((prev) => !prev);
        }}
        whileTap={reducedMotion ? undefined : { scale: 0.96 }}
        transition={SPRING_BOUNCE}
        aria-expanded={open}
        aria-label={open ? 'Close share menu' : sent ? 'Link sent' : label}
        className={`relative inline-flex items-center justify-center rounded-full border font-bold cursor-pointer backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF] ${sizeClass} ${
          sent
            ? 'bg-emerald-600 border-emerald-500 text-white shadow-md'
            : open
              ? 'bg-slate-900 text-white border-slate-700 dark:bg-white dark:text-slate-900'
              : 'bg-white/65 dark:bg-white/10 border-white/60 dark:border-white/20 text-slate-900 dark:text-white hover:bg-white/85 dark:hover:bg-white/15'
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
          {sent ? (
            <motion.span
              key="sent"
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.7, opacity: 0 }}
              transition={SPRING_BOUNCE}
              className="inline-flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              Sent
            </motion.span>
          ) : open ? (
            <motion.span
              key="close"
              initial={{ scale: 0.7, opacity: 0, rotate: -45 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              exit={{ scale: 0.7, opacity: 0 }}
              transition={SPRING_BOUNCE}
              className="inline-flex items-center gap-1.5"
            >
              <X className="w-4 h-4" />
              Close
            </motion.span>
          ) : (
            <motion.span
              key="share"
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.85, opacity: 0 }}
              transition={SPRING_BOUNCE}
              className="inline-flex items-center gap-1.5"
            >
              <Share2 className="w-4 h-4" />
              {label}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      <DropletBurst active={sent} color="#10b981" />
    </div>
  );
}
