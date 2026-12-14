import { useCallback, useEffect, useRef, useState } from 'react';
import type { Command, Live, Role, ServerMessage, StateMessage } from '../common/show';

/**
 * The page's line to the core: one WebSocket that sends commands and receives the whole
 * state on every change. It reconnects by itself (0.5 s, doubling to 5 s); meanwhile the
 * page keeps showing — and the wall keeps drawing — the last state it had.
 */

const SESSION = 'stage_key';
const DEVICE = 'stage_device_key';

/** The key: handed to this PC's own windows in the address (#key=…), or kept by a paired device. */
export function takeKey(): string | null {
  const m = location.hash.match(/key=([\w-]+)/);
  if (m) {
    sessionStorage.setItem(SESSION, m[1]!);
    history.replaceState(null, '', location.pathname + location.search);
  }
  return sessionStorage.getItem(SESSION) ?? localStorage.getItem(DEVICE);
}
export function keepDeviceKey(key: string) {
  localStorage.setItem(DEVICE, key);
}
export function forgetKeys() {
  sessionStorage.removeItem(SESSION);
  localStorage.removeItem(DEVICE);
}

export interface Connection {
  online: boolean;
  role: Role | null;
  local: boolean;
  state: StateMessage | null;
  /** Server time − this device's time, ms (fades are timed by the core's clock). */
  offset: number;
  denied: boolean;
  error: string | null;
  send: (cmd: Command) => void;
  beat: (fps: number) => void;
  key: string | null;
}

export function useConnection(): Connection {
  const [key] = useState(takeKey);
  const [online, setOnline] = useState(false);
  const [role, setRole] = useState<Role | null>(null);
  const [local, setLocal] = useState(false);
  const [state, setState] = useState<StateMessage | null>(null);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stop = false;
    let wait = 500;
    let timer = 0;
    const open = () => {
      if (stop) return;
      const sock = new WebSocket(
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`,
      );
      ws.current = sock;
      sock.onopen = () => sock.send(JSON.stringify({ t: 'auth', key }));
      sock.onmessage = (e) => {
        const msg = JSON.parse(String(e.data)) as ServerMessage;
        if (msg.t === 'hello') {
          wait = 500;
          setOnline(true);
          setRole(msg.role);
          setLocal(msg.local);
          // The pictures and videos load with a cookie made from the key.
          if (key)
            void fetch('/api/session', {
              method: 'POST',
              headers: { authorization: `Bearer ${key}` },
            });
        } else if (msg.t === 'state') {
          // Kept unless it moves by more than 50 ms, so network jitter doesn't redraw.
          const off = msg.now - Date.now();
          setOffset((o) => (Math.abs(o - off) > 50 ? off : o));
          setState(msg);
        } else if (msg.t === 'denied') {
          setDenied(true);
          stop = true;
        } else if (msg.t === 'error') {
          setError(msg.msg);
          window.setTimeout(() => setError(null), 4000);
        }
      };
      sock.onclose = () => {
        setOnline(false);
        if (stop) return;
        timer = window.setTimeout(open, wait);
        wait = Math.min(5000, wait * 2);
      };
    };
    open();
    return () => {
      stop = true;
      window.clearTimeout(timer);
      ws.current?.close();
    };
  }, [key]);

  const send = useCallback((cmd: Command) => {
    const s = ws.current;
    if (s?.readyState === WebSocket.OPEN) s.send(JSON.stringify({ t: 'cmd', cmd }));
  }, []);
  const beat = useCallback((fps: number) => {
    const s = ws.current;
    if (s?.readyState === WebSocket.OPEN) s.send(JSON.stringify({ t: 'beat', fps }));
  }, []);

  return { online, role, local, state, offset, denied, error, send, beat, key };
}

/**
 * The core's clock (ms), redrawn every frame while a fade runs and still otherwise. It
 * ticks once after each change of the live state, then keeps going until the fade ends.
 */
export function useCoreNow(live: Live | undefined, offset: number): number {
  const [now, setNow] = useState(() => Date.now() + offset);
  const end = live?.fade ? live.fade.start + live.fade.dur * 1000 : 0;
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const t = Date.now() + offset;
      setNow(t);
      if (t < end) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [end, offset, live]);
  return now;
}
