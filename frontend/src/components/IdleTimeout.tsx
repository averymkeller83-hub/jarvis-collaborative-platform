import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { clearToken } from '@/lib/api';
import { Timer, LogOut } from 'lucide-react';

const IDLE_LIMIT_MS = 30 * 60 * 1000; // 30 minutes
const WARNING_BEFORE_MS = 60 * 1000;   // show warning 60s before logout

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'scroll'] as const;

export function IdleTimeout() {
  const navigate = useNavigate();
  const [showWarning, setShowWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>();
  const warningTimer = useRef<ReturnType<typeof setTimeout>>();
  const countdownInterval = useRef<ReturnType<typeof setInterval>>();

  const logout = useCallback(() => {
    clearTimers();
    clearToken();
    navigate('/login', { replace: true });
  }, [navigate]);

  function clearTimers() {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    if (warningTimer.current) clearTimeout(warningTimer.current);
    if (countdownInterval.current) clearInterval(countdownInterval.current);
  }

  const resetIdle = useCallback(() => {
    clearTimers();
    setShowWarning(false);

    // Set warning timer
    warningTimer.current = setTimeout(() => {
      setShowWarning(true);
      setSecondsLeft(Math.ceil(WARNING_BEFORE_MS / 1000));
      countdownInterval.current = setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            clearInterval(countdownInterval.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }, IDLE_LIMIT_MS - WARNING_BEFORE_MS);

    // Set logout timer
    idleTimer.current = setTimeout(logout, IDLE_LIMIT_MS);
  }, [logout]);

  useEffect(() => {
    resetIdle();

    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, resetIdle, { passive: true });
    }

    return () => {
      clearTimers();
      for (const event of ACTIVITY_EVENTS) {
        window.removeEventListener(event, resetIdle);
      }
    };
  }, [resetIdle]);

  if (!showWarning) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-[#1a1a2e] border border-white/[0.1] rounded-2xl shadow-2xl p-6 w-80 text-center">
        <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/10 flex items-center justify-center mb-4">
          <Timer className="w-6 h-6 text-amber-400" />
        </div>
        <h2 className="text-white text-lg font-semibold mb-1">Session Expiring</h2>
        <p className="text-white/50 text-sm mb-4">
          You'll be logged out in <span className="text-amber-400 font-mono font-bold">{secondsLeft}s</span> due to inactivity.
        </p>
        <div className="flex gap-3">
          <button
            onClick={logout}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm text-white/60 hover:text-white border border-white/[0.1] hover:bg-white/[0.06] rounded-lg transition-all"
          >
            <LogOut className="w-4 h-4" />
            Log out
          </button>
          <button
            onClick={resetIdle}
            className="flex-1 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-all"
          >
            Stay logged in
          </button>
        </div>
      </div>
    </div>
  );
}
