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

  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setWidth(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  if (!state) return <div className="wall" />;
  return (
    <div className="wall">
      <Wall
        show={state.show}
        live={state.live}
        now={now}
        blurScale={width / state.show.settings.output.width}
      />
    </div>
  );
}
