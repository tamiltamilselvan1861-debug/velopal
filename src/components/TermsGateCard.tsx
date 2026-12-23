import { useRef, useState } from 'react';
import { CheckCircle2, ScrollText } from 'lucide-react';
import { APP_CONFIG, FULL_TERMS_SECTIONS } from '../config/appConfig';

interface TermsGateCardProps {
  acceptedVersion?: string;
  acceptedAt?: string;
  onAccept: (version: string) => Promise<void> | void;
  compact?: boolean;
}

export function TermsGateCard({
  acceptedVersion,
  acceptedAt,
  onAccept,
  compact = false,
}: TermsGateCardProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const alreadyAcceptedCurrent = acceptedVersion === APP_CONFIG.termsVersion && Boolean(acceptedAt);
  const [scrolledToBottom, setScrolledToBottom] = useState(alreadyAcceptedCurrent);
  const [checked, setChecked] = useState(alreadyAcceptedCurrent);
  const [saving, setSaving] = useState(false);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 24) {
      setScrolledToBottom(true);
    }
  };

  const handleConfirm = async () => {
    if (!checked || saving) return;
    setSaving(true);
    try {
      await onAccept(APP_CONFIG.termsVersion);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <ScrollText className="w-4 h-4 text-[#6344f5] dark:text-[#b4a4ff]" />
          Terms &amp; Conditions (v{APP_CONFIG.termsVersion})
        </div>
        {alreadyAcceptedCurrent && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Accepted
          </span>
        )}
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        tabIndex={0}
        aria-label="Scrollable terms and conditions"
        className={`rounded-[20px] glass-subtle border border-slate-900/10 dark:border-white/10 p-4 overflow-y-auto space-y-3.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed ${
          compact ? 'max-h-56' : 'max-h-80'
        }`}
      >
        {FULL_TERMS_SECTIONS.map((sec) => (
          <div key={sec.heading} className="space-y-1">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">{sec.heading}</h3>
            <p>{sec.body}</p>
          </div>
        ))}
        <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-900/10 dark:border-white/10">
          End of Terms &amp; Conditions — Version {APP_CONFIG.termsVersion}.
        </p>
      </div>

      {!scrolledToBottom && !alreadyAcceptedCurrent && (
        <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
          Please scroll to the bottom of the terms box to unlock the agreement checkbox.
        </p>
      )}

      <label
        className={`flex items-start gap-2.5 text-xs leading-relaxed ${
          scrolledToBottom || alreadyAcceptedCurrent
            ? 'text-slate-800 dark:text-slate-100 cursor-pointer'
            : 'text-slate-400 dark:text-slate-500 cursor-not-allowed'
        }`}
      >
        <input
          type="checkbox"
          disabled={!scrolledToBottom && !alreadyAcceptedCurrent}
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-[#6344f5] shrink-0"
        />
        <span>
          I confirm I am 18+, agree to strictly platonic public-place outings, accept the 15% platform commission, zero off-platform payments, and understand violations cause account suspension.
        </span>
      </label>

      {alreadyAcceptedCurrent && acceptedAt ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Saved version: <strong>{acceptedVersion}</strong> · Accepted on{' '}
          <strong>{new Date(acceptedAt).toLocaleString()}</strong>
        </p>
      ) : (
        <button
          type="button"
          disabled={!checked || saving}
          onClick={handleConfirm}
          className="glass-btn w-full sm:w-auto min-h-[44px] px-6 rounded-[16px] bg-[#6344f5] dark:bg-[#8b74ff] text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {saving ? 'Saving acceptance...' : 'Accept Terms & Save Timestamp'}
        </button>
      )}
    </div>
  );
}
