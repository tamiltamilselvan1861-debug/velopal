import { useEffect, useState, type FormEvent } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { ChatCircleDots, PaperPlaneRight, ShieldCheck } from '@phosphor-icons/react';
import { useVeloPal } from '../context/VeloPalContext';
import { db } from '../services/firebase';
import type { ChatMessage } from '../types/velopal';
import { EmptyStateDoodle } from './EmptyStateDoodle';
import { GreenVerifiedTick } from './GreenVerifiedTick';

interface ChatViewProps {
  initialBookingId?: string | null;
}

const QUICK_PROMPTS = [
  'I am on my way to the café entrance.',
  'Shall we meet near the main lobby?',
  'Running 5 minutes late, see you shortly!',
];

export function ChatView({ initialBookingId }: ChatViewProps) {
  const { bookings, companions, profile, sendChatMessage } = useVeloPal();

  const chatBookings = bookings.filter((b) =>
    ['accepted', 'confirmed', 'completed'].includes(b.status)
  );

  const [selectedId, setSelectedId] = useState<string>(
    initialBookingId && chatBookings.some((b) => b.id === initialBookingId)
      ? initialBookingId
      : chatBookings[0]?.id || ''
  );
  const [thread, setThread] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');

  const activeBooking = chatBookings.find((b) => b.id === selectedId) ?? chatBookings[0];

  // Live Firestore listener for selected booking's messages
  useEffect(() => {
    if (!activeBooking) {
      setThread([]);
      return;
    }
    const q = query(
      collection(db, 'bookings', activeBooking.id, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setThread(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              bookingId: activeBooking.id,
              senderId: String(x.senderId || ''),
              senderName: String(x.senderName || ''),
              text: String(x.text || ''),
              wasFiltered: Boolean(x.wasFiltered),
              createdAt: x.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            };
          })
        );
      },
      () => setThread([])
    );
    return unsub;
  }, [activeBooking?.id]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBooking || !draft.trim()) return;
    await sendChatMessage(activeBooking.id, draft);
    setDraft('');
  };

  if (chatBookings.length === 0) {
    return (
      <div className="relative glass-tint-violet rounded-[30px] p-10 text-center space-y-4 animate-spring-in overflow-hidden">
        <EmptyStateDoodle className="w-56 h-28 absolute top-2 left-1/2 -translate-x-1/2 opacity-85" />
        <div className="relative z-10 flex justify-center">
          <div className="w-20 h-20 rounded-[26px] bg-gradient-to-br from-[#FF4D8D] via-[#7C5CFF] to-[#4DB8FF] border-2 border-white/70 shadow-2xl flex items-center justify-center text-white">
            <ChatCircleDots className="w-10 h-10" weight="duotone" />
          </div>
        </div>
        <h1 className="relative z-10 font-display text-2xl font-extrabold text-slate-950 dark:text-white">
          No active chats yet
        </h1>
        <p className="relative z-10 text-sm font-medium text-slate-700 dark:text-slate-200 max-w-sm mx-auto">
          In-app chat unlocks automatically once a booking is accepted by the partner.
        </p>
      </div>
    );
  }

  return (
    <div className="grid lg:grid-cols-12 gap-5 animate-spring-in pb-6">
      <aside className="lg:col-span-4 space-y-2.5">
        <h1 className="font-display text-2xl font-extrabold text-slate-950 dark:text-white mb-2">
          Messages
        </h1>
        {chatBookings.map((booking) => {
          const isSelected = activeBooking?.id === booking.id;
          return (
            <div
              key={booking.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedId(booking.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedId(booking.id);
                }
              }}
              className={`w-full text-left p-4 rounded-[24px] transition-all cursor-pointer ${
                isSelected
                  ? 'glass-tint-pink ring-2 ring-[#FF4D8D]/50'
                  : 'glass-panel hover:bg-white/65 dark:hover:bg-slate-800/60'
              }`}
            >
              <div className="font-extrabold text-sm text-slate-950 dark:text-white flex items-center gap-1.5">
                <span className="truncate">
                  {booking.companionOwnerId === profile.uid ? booking.customerName : booking.companionName}
                </span>
                {booking.companionOwnerId !== profile.uid && (
                  <GreenVerifiedTick
                    verified={companions.some(
                      (c) => c.id === booking.companionId && c.approvalStatus === 'approved'
                    )}
                    size="sm"
                  />
                )}
              </div>
              <div className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate mt-0.5">
                {booking.activity} · {booking.date}
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-1">
                {booking.meetingPlace}
              </div>
            </div>
          );
        })}
      </aside>

      <section className="lg:col-span-8 glass-panel rounded-[28px] flex flex-col min-h-[460px] max-h-[68vh] overflow-hidden">
        <div className="p-4 border-b border-slate-900/10 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base font-extrabold text-slate-950 dark:text-white truncate flex items-center gap-1.5">
              <span className="truncate">
                {activeBooking?.companionOwnerId === profile.uid
                  ? activeBooking?.customerName
                  : activeBooking?.companionName}
              </span>
              {activeBooking && activeBooking.companionOwnerId !== profile.uid && (
                <GreenVerifiedTick
                  verified={companions.some(
                    (c) => c.id === activeBooking.companionId && c.approvalStatus === 'approved'
                  )}
                  size="sm"
                />
              )}
            </h2>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
              {activeBooking?.meetingPlace} · {activeBooking?.date} {activeBooking?.timeSlot}
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-tint-mint text-[11px] font-extrabold text-slate-900 dark:text-white shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2DE2A6]" weight="fill" />
            Numbers masked
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="text-center text-[11px] font-medium text-slate-500 dark:text-slate-400 py-1">
            Keep conversations strictly platonic. Phone numbers and banned phrases are automatically filtered.
          </div>

          {thread.length === 0 ? (
            <p className="text-center text-xs font-medium text-slate-500 dark:text-slate-400 pt-10">
              No messages yet. Say hello and confirm the public meeting spot!
            </p>
          ) : (
            thread.map((msg) => {
              const mine = msg.senderId === profile.uid;
              return (
                <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5 px-1">
                    {mine ? 'You' : msg.senderName}
                  </span>
                  <div
                    className={`max-w-[82%] px-4 py-2.5 rounded-[20px] text-sm leading-relaxed ${
                      mine
                        ? 'bg-gradient-to-br from-[#7C5CFF] to-[#FF4D8D] text-white rounded-br-md shadow-md'
                        : 'glass-panel-strong text-slate-950 dark:text-slate-100 rounded-bl-md'
                    }`}
                  >
                    {msg.text}
                  </div>
                  {msg.wasFiltered && (
                    <span className="text-[10px] text-amber-700 dark:text-[#FFD93D] mt-0.5 px-1">
                      Filtered by VeloPal safety rules
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="p-3 border-t border-slate-900/10 dark:border-white/10 space-y-2.5">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => setDraft(prompt)}
                className="text-[11px] font-semibold px-3 py-1.5 rounded-full glass-subtle text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>
          <form onSubmit={handleSend} className="flex items-center gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a friendly message (numbers hidden automatically)..."
              aria-label="Message input"
              className="glass-input flex-1 h-11 px-4 rounded-full text-sm"
            />
            <button
              type="submit"
              aria-label="Send message"
              className="btn-gradient-primary w-11 h-11 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <PaperPlaneRight className="w-4 h-4" weight="fill" />
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
