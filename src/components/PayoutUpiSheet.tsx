import { useEffect, useState } from 'react';
import { CheckCircle, Lock, ShieldCheck, Warning, WarningCircle, X } from '@phosphor-icons/react';
import type { PartnerPayoutUpi } from '../types/velopal';
import { evaluateUpiNameMatch, maskUpiId, validatePayoutUpiId } from '../utils/velopalLogic';
import { SubmitMorph, type SubmitMorphStatus } from './glass';

interface PayoutUpiSheetProps {
  open: boolean;
  current: PartnerPayoutUpi | null;
  verifiedName?: string;
  lockStatus: { allowed: boolean; reason?: string };
  onClose: () => void;
  onSave: (upiId: string, holderName: string) => Promise<{ ok: boolean; error?: string }>;
}

export function PayoutUpiSheet({
  open,
  current,
  verifiedName,
  lockStatus,
  onClose,
  onSave,
}: PayoutUpiSheetProps) {
  const [upiInput, setUpiInput] = useState(current?.upiId || '');
  const [holderInput, setHolderInput] = useState(current?.holderName || '');
  const [upiError, setUpiError] = useState('');
  const [holderError, setHolderError] = useState('');
  const [confirmingChange, setConfirmingChange] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SubmitMorphStatus>('idle');

  useEffect(() => {
    if (open) {
      setUpiInput(current?.upiId || '');
      setHolderInput(current?.holderName || '');
      setUpiError('');
      setHolderError('');
      setConfirmingChange(false);
      setSaving(false);
      setSaveStatus('idle');
    }
  }, [open, current]);

  if (!open) return null;

  const isReplacing = Boolean(current?.upiId);
  const trimmedVerified = (verifiedName || '').trim();
  const trimmedHolder = holderInput.trim();
  const liveMatch =
    trimmedVerified && trimmedHolder.length >= 2
      ? evaluateUpiNameMatch(trimmedVerified, trimmedHolder)
      : null;

  const handleSubmit = async (skipConfirm = false) => {
    setUpiError('');
    setHolderError('');
    if (!lockStatus.allowed) return;

    const check = validatePayoutUpiId(upiInput);
    const cleanHolder = holderInput.trim();
    let hasError = false;
    if (!check.valid) {
      setUpiError(check.error || 'Enter a valid UPI ID.');
      hasError = true;
    }
    if (cleanHolder.length < 2) {
      setHolderError('Enter the name as shown in your UPI app.');
      hasError = true;
    }
    if (hasError) return;

    if (isReplacing && check.normalized !== current?.upiId && !skipConfirm) {
      setConfirmingChange(true);
      return;
    }

    setSaving(true);
    setSaveStatus('loading');
    try {
      const res = await onSave(check.normalized, cleanHolder);
      if (res.ok) {
        setSaveStatus('success');
        window.setTimeout(() => onClose(), 650);
      } else {
        setSaveStatus('error');
        setUpiError(res.error || 'Could not save payout UPI ID.');
        setConfirmingChange(false);
        window.setTimeout(() => setSaveStatus('idle'), 1500);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payout-upi-sheet-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md glass-panel-strong rounded-t-[28px] sm:rounded-[28px] p-5 pb-8 sm:p-6 space-y-4 border border-white/40 dark:border-white/20 shadow-2xl animate-glass-modal-enter max-h-[90vh] overflow-y-auto"
      >
        {/* Drag handle */}
        <div className="flex justify-center sm:hidden -mt-1 mb-1">
          <div className="w-10 h-1.5 rounded-full bg-slate-400/50" />
        </div>

        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="payout-upi-sheet-title"
              className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight"
            >
              {isReplacing ? 'Update Payout UPI' : 'Add Payout UPI'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Only 1 active UPI ID is stored privately for your payouts.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payout UPI sheet"
            className="w-9 h-9 rounded-full glass-subtle flex items-center justify-center text-slate-600 dark:text-slate-200 cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {!lockStatus.allowed && (
          <div className="rounded-[18px] bg-amber-500/12 border border-amber-500/35 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
            <Lock size={18} weight="duotone" className="shrink-0 mt-0.5 text-amber-500" />
            <div>
              <p className="font-bold">24-hour payout safety lock active</p>
              <p className="mt-0.5 leading-relaxed">{lockStatus.reason}</p>
            </div>
          </div>
        )}

        {confirmingChange ? (
          <div className="rounded-[20px] glass-subtle p-4 space-y-4 border border-amber-500/35">
            <div className="flex items-start gap-2.5">
              <WarningCircle size={22} weight="duotone" className="text-amber-500 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-700 dark:text-slate-200 space-y-1">
                <p className="font-bold text-sm text-slate-900 dark:text-white">
                  Payouts will go to this new UPI ID. Continue?
                </p>
                <p>
                  Old: <span className="font-mono font-semibold">{maskUpiId(current?.upiId)}</span>
                </p>
                <p>
                  New:{' '}
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {upiInput.trim().toLowerCase()}
                  </span>
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmingChange(false)}
                disabled={saving}
                className="min-h-[44px] rounded-[14px] glass-subtle text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSubmit(true)}
                disabled={saving}
                className="min-h-[44px] rounded-[14px] bg-gradient-to-r from-[#7C5CFF] to-[#FF4FA3] text-white text-xs font-bold shadow-md cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Yes, update UPI'}
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmit(false);
            }}
            className="space-y-3.5"
          >
            {trimmedVerified && (
              <div className="rounded-[16px] glass-subtle px-3.5 py-2.5 border border-emerald-500/25 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Verified ID Name (Locked)
                  </div>
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    {trimmedVerified}
                  </div>
                </div>
                <Lock size={15} weight="duotone" className="text-emerald-500 shrink-0" />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                UPI ID
              </label>
              <input
                type="text"
                value={upiInput}
                disabled={!lockStatus.allowed || saving}
                onChange={(e) => {
                  setUpiInput(e.target.value);
                  setUpiError('');
                }}
                placeholder="name@okaxis"
                autoComplete="off"
                className="w-full min-h-[46px] rounded-[14px] glass-input px-3.5 text-sm font-mono text-slate-900 dark:text-white disabled:opacity-55"
              />
              {upiError && <p className="text-[11px] font-medium text-rose-500 mt-1">{upiError}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Name as shown in your UPI app (must match your ID name)
              </label>
              <input
                type="text"
                value={holderInput}
                disabled={!lockStatus.allowed || saving}
                onChange={(e) => {
                  setHolderInput(e.target.value);
                  setHolderError('');
                }}
                placeholder="Full name as on bank/UPI"
                className="w-full min-h-[46px] rounded-[14px] glass-input px-3.5 text-sm text-slate-900 dark:text-white disabled:opacity-55"
              />
              {holderError && <p className="text-[11px] font-medium text-rose-500 mt-1">{holderError}</p>}
            </div>

            {liveMatch && (
              <div
                className={`rounded-[16px] px-3.5 py-2.5 text-xs flex items-start gap-2 border ${
                  liveMatch.status === 'match'
                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                    : liveMatch.status === 'partial'
                      ? 'bg-amber-500/14 border-amber-500/35 text-amber-800 dark:text-amber-200'
                      : 'bg-rose-500/14 border-rose-500/35 text-rose-800 dark:text-rose-200'
                }`}
              >
                {liveMatch.status === 'match' ? (
                  <CheckCircle size={16} weight="fill" className="text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <Warning
                    size={16}
                    weight="fill"
                    className={liveMatch.status === 'partial' ? 'text-amber-500 shrink-0 mt-0.5' : 'text-rose-500 shrink-0 mt-0.5'}
                  />
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-bold flex items-center justify-between gap-2">
                    <span>
                      {liveMatch.status === 'match'
                        ? 'Name matches your ID'
                        : liveMatch.status === 'partial'
                          ? 'Name partly matches. Admin will review'
                          : "Name doesn't match your ID. Use a UPI ID registered in your own name."}
                    </span>
                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-white/40 dark:bg-black/25 tabular-nums shrink-0">
                      {liveMatch.score}%
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
              <ShieldCheck size={15} weight="fill" className="text-emerald-500 shrink-0" />
              Stored privately — customers can never view your payout UPI ID.
            </div>

            <SubmitMorph
              type="submit"
              status={saveStatus}
              disabled={!lockStatus.allowed || saving}
              icon={<CheckCircle size={18} weight="bold" />}
              idleLabel="Save UPI"
              loadingLabel="Saving UPI…"
              successLabel="UPI saved!"
              errorLabel="Check UPI details"
            />
          </form>
        )}

        {current?.history && current.history.length > 0 && (
          <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Recent UPI changes (last {current.history.length})
            </p>
            <div className="space-y-1.5">
              {current.history.slice(0, 5).map((entry, idx) => (
                <div
                  key={`${entry.timestamp}_${idx}`}
                  className="rounded-xl glass-subtle px-3 py-2 text-[11px] flex items-center justify-between gap-2"
                >
                  <span className="font-mono text-slate-700 dark:text-slate-200 truncate">
                    {entry.oldValue ? `${maskUpiId(entry.oldValue)} → ` : 'Added '}
                    {maskUpiId(entry.newValue)}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                    {new Date(entry.timestamp).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
