import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { formatDate } from '../../../lib/format';

interface EarlyBirdCountdownProps {
  deadlineIso: string;
}

interface RemainingTime {
  days: number;
  hours: number;
  minutes: number;
  expired: boolean;
}

function computeRemaining(deadlineMs: number, nowMs: number): RemainingTime {
  const diff = deadlineMs - nowMs;
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, expired: true };
  }
  const totalMinutes = Math.floor(diff / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  return { days, hours, minutes, expired: false };
}

export function EarlyBirdCountdown({ deadlineIso }: EarlyBirdCountdownProps) {
  const deadlineMs = new Date(deadlineIso).getTime();
  const [remaining, setRemaining] = useState<RemainingTime | null>(() => {
    if (Number.isNaN(deadlineMs)) return null;
    return computeRemaining(deadlineMs, Date.now());
  });

  useEffect(() => {
    if (Number.isNaN(deadlineMs)) return;
    setRemaining(computeRemaining(deadlineMs, Date.now()));
    const interval = window.setInterval(() => {
      setRemaining(computeRemaining(deadlineMs, Date.now()));
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [deadlineMs]);

  if (!remaining || remaining.expired) return null;

  return (
    <div className="mt-3 rounded-lg border border-amber-300/80 bg-amber-50/90 px-3 py-2.5 text-xs text-amber-950">
      <div className="flex items-center gap-1.5 font-semibold text-[#92400E]">
        <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>Early-bird rate closes {formatDate(deadlineIso)}</span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center tabular-nums">
        <div className="rounded-md border border-amber-200 bg-white px-2 py-1.5">
          <span className="block text-sm font-bold text-slate-900">{remaining.days}</span>
          <span className="block text-[10px] font-medium tracking-wide text-slate-600 uppercase">
            {remaining.days === 1 ? 'Day' : 'Days'}
          </span>
        </div>
        <div className="rounded-md border border-amber-200 bg-white px-2 py-1.5">
          <span className="block text-sm font-bold text-slate-900">{remaining.hours}</span>
          <span className="block text-[10px] font-medium tracking-wide text-slate-600 uppercase">
            {remaining.hours === 1 ? 'Hour' : 'Hours'}
          </span>
        </div>
        <div className="rounded-md border border-amber-200 bg-white px-2 py-1.5">
          <span className="block text-sm font-bold text-slate-900">{remaining.minutes}</span>
          <span className="block text-[10px] font-medium tracking-wide text-slate-600 uppercase">
            {remaining.minutes === 1 ? 'Min' : 'Mins'}
          </span>
        </div>
      </div>
    </div>
  );
}
