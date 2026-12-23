import { useState } from 'react';
import { ShieldCheck, Users } from 'lucide-react';

interface OnboardingModalProps {
  open: boolean;
  onAccept: () => void;
}

export function OnboardingModal({ open, onAccept }: OnboardingModalProps) {
  const [isAdult, setIsAdult] = useState(false);
  const [isPlatonic, setIsPlatonic] = useState(false);

  if (!open) return null;

  const canContinue = isAdult && isPlatonic;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/45 backdrop-blur-md"
    >
      <div className="glass-panel-strong glass-tint-violet rounded-t-[32px] sm:rounded-[32px] w-full max-w-lg p-6 sm:p-8 space-y-5 animate-spring-in">
        <div className="glass-drag-handle sm:hidden -mt-2 mb-1" aria-hidden="true" />
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#6344f5]/15 dark:bg-[#8b74ff]/20 text-[#6344f5] dark:text-[#b4a4ff] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 id="onboarding-title" className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-tight">
              Welcome to VeloPal
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Verified, strictly platonic companionship (18+)
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
          Book friendly companions for coffee, city walks, movie screenings, event plus-ones, language practice, and travel exploring.
          Romantic, sexual, or intimate services are strictly prohibited. All first meetings take place in public venues only.
        </p>

        <div className="space-y-3 pt-1">
          <label className="flex items-start gap-3 p-3.5 rounded-[20px] glass-subtle cursor-pointer min-h-[48px]">
            <input
              type="checkbox"
              checked={isAdult}
              onChange={(e) => setIsAdult(e.target.checked)}
              className="mt-0.5 w-5 h-5 accent-[#6344f5] rounded shrink-0 cursor-pointer"
            />
            <span className="text-sm text-slate-800 dark:text-slate-100 leading-snug">
              I confirm that I am <strong>18 years or older</strong>.
            </span>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-[20px] glass-subtle cursor-pointer min-h-[48px]">
            <input
              type="checkbox"
              checked={isPlatonic}
              onChange={(e) => setIsPlatonic(e.target.checked)}
              className="mt-0.5 w-5 h-5 accent-[#6344f5] rounded shrink-0 cursor-pointer"
            />
            <span className="text-sm text-slate-800 dark:text-slate-100 leading-snug">
              I agree to keep every outing <strong>strictly platonic</strong>, respectful, and in a public meeting place.
            </span>
          </label>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Users className="w-4 h-4 shrink-0" />
          <span>Phone numbers stay hidden in chat. Violations lead to permanent removal.</span>
        </div>

        <button
          type="button"
          disabled={!canContinue}
          onClick={onAccept}
          className={`glass-btn w-full min-h-[48px] rounded-[20px] font-semibold text-sm text-white transition-all cursor-pointer ${
            canContinue
              ? 'bg-[#6344f5] hover:bg-[#5132e3] dark:bg-[#8b74ff] dark:hover:bg-[#9f8cff] shadow-lg shadow-[#6344f5]/25'
              : 'bg-slate-400/60 dark:bg-slate-700 cursor-not-allowed opacity-75'
          }`}
        >
          Agree & Enter VeloPal
        </button>
      </div>
    </div>
  );
}
