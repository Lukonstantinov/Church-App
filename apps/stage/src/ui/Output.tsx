import { useEffect, useRef, useState } from 'react';
import { useConnection, useCoreNow } from './connection';
import { Wall } from './Picture';

/**
 * The wall: the picture alone, full screen. Opened by the app on the LED output, or by OBS
 * (Browser Source) on this PC. It keeps drawing the last state when the line to the core
 * drops, and tells the core every second how many frames it drew — the core restarts it if
 * that stops (a frozen graphics driver).
 */
export function Output() {
  const conn = useConnection();
  const { state, beat } = conn;
  const frames = useRef(0);

  // The frame counter runs always: it is the wall's heartbeat.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      frames.current++;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    let last = performance.now();
    const t = window.setInterval(() => {
      const at = performance.now();
      beat((frames.current * 1000) / (at - last));
      frames.current = 0;
      last = at;
    }, 1000);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(t);
    };
  }, [beat]);

  // During a fade the picture is redrawn every frame (the core's clock decides where it is).
  const now = useCoreNow(state?.live, conn.offset);

  const [view, setView] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setView({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  if (!state) return <div className="wall" />;
  // The picture keeps the LED wall's shape (Setup → output size) in the middle of whatever
  // display it is on, black above and below. Through a 1920×1080 capture card ProPresenter
  // then crops the black away («Fill») and the wall shows exactly what the console previews.
  const out = state.show.settings.output;
  const ratio = out.width / out.height;
  const bandW = Math.min(view.w, view.h * ratio);
  return (
    <div className="wall">
      <div className="wall-band" style={{ width: bandW, height: bandW / ratio }}>
        <Wall show={state.show} live={state.live} now={now} blurScale={bandW / out.width} />
      </div>
    </div>
  );
}
