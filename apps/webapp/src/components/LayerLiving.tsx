import { useContext, useEffect, useRef, useState } from 'react';
import { livingGradeSchema, type LivingEffect } from '@church/shared';
import { createScene, loadPicture } from '../lib/livingPicture';
import { FullMotion, useEffectQuality, watchOffscreen } from '../lib/perf';
import { claimGpuCanvas, gpuRecordingLoop } from './GpuEffect';

/**
 * «Living picture» effects on a poster's picture layer (`living`): the living-picture engine
 * (lib/livingPicture.ts) draws the picture with its effects — fire, water, wind, smoke… each in
 * its own area — on a canvas over the still picture, which is hidden while it runs.
 *
 * - The engine draws whole loops: live it runs on its own 10-second loop; a recording hands
 *   over its own length (holdGpu), so every effect comes round exactly in the video.
 * - It is one of the few WebGL canvases a phone allows (claimGpuCanvas) and is stepped by the
 *   recorder like the other graphics-chip effects.
 * - The engine's picture is solid: a cut-out's outline comes from the layer's mask round it.
 */

const LIVE_LOOP = 10;
/** The engine's canvas, longest side: the screen's sharpness, a recording's a little more. */
const MAX_SIDE = 1280;
const MAX_SIDE_RECORDING = 1920;
const NO_GRADE = livingGradeSchema.parse({});

export function LayerLiving({
  url,
  effects,
  onLive,
}: {
  url: string;
  effects: LivingEffect[];
  /** Told when the moving picture is drawn (the still one under it can hide) and when not. */
  onLive: (live: boolean) => void;
}) {
  const holder = useRef<HTMLSpanElement>(null);
  const quality = useEffectQuality();
  const recording = useContext(FullMotion);
  const still = quality === 'still';
  const current = useRef(effects);
  const onLiveRef = useRef(onLive);
  useEffect(() => {
    current.current = effects;
    onLiveRef.current = onLive;
  });
  // The engine studies the picture at one size: made again when the layer's size changes a lot.
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = holder.current;
    if (!el || still) return;
    const stop = watchOffscreen(el);
    const measure = () => {
      const r = Math.min(2, window.devicePixelRatio || 1);
      let w = el.clientWidth * r;
      let h = el.clientHeight * r;
      if (w < 2 || h < 2) return;
      const k = Math.min(1, (recording ? MAX_SIDE_RECORDING : MAX_SIDE) / Math.max(w, h));
      w = Math.max(16, Math.round(w * k));
      h = Math.max(16, Math.round(h * k));
      setSize((was) =>
        was && Math.abs(was.w - w) / was.w < 0.3 && Math.abs(was.h - h) / was.h < 0.3
          ? was
          : { w, h },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      stop();
    };
  }, [still, recording]);

  useEffect(() => {
    const el = holder.current;
    if (!el || still || !size) return;
    let stopped = false;
    let frame = 0;
    let cleanup: (() => void) | null = null;
    void (async () => {
      const picture = await loadPicture(url);
      if (stopped) return;
      const scene = await createScene(picture, size.w, size.h);
      if ('close' in picture) picture.close();
      if (stopped) return scene.dispose();
      const canvas = scene.canvas;
      canvas.className = 'absolute inset-0 h-full w-full';
      const draw = (seconds: number) => {
        const rec = gpuRecordingLoop();
        const loop = claim?.entry.held && rec > 0 ? rec : LIVE_LOOP;
        scene.draw({ effects: current.current, grade: NO_GRADE, seconds: loop }, seconds / loop);
      };
      const claim = claimGpuCanvas(canvas, draw);
      if (!claim) return scene.dispose();
      el.appendChild(canvas);
      draw(0);
      onLiveRef.current(true);
      // Its own clock: 30 drawings a second, none while off screen, hidden or recorded.
      const start = performance.now();
      let last = 0;
      const tick = (now: number) => {
        frame = requestAnimationFrame(tick);
        if (claim.entry.held || now - last < 33 || document.hidden || el.closest('[data-off]'))
          return;
        last = now;
        draw((now - start) / 1000);
      };
      frame = requestAnimationFrame(tick);
      cleanup = () => {
        claim.release();
        canvas.remove();
        scene.dispose();
        onLiveRef.current(false);
      };
      if (stopped) cleanup();
    })().catch(() => {
      // No WebGL 2 or no picture: the still picture stays.
    });
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      cleanup?.();
    };
  }, [url, size, still]);

  if (still) return null;
  return <span ref={holder} aria-hidden="true" className="living-clip" data-exact-mask="" />;
}
