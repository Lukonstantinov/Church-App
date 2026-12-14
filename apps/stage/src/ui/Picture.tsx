import { useEffect, useRef, type CSSProperties } from 'react';
import {
  SHADER_KINDS,
  ShaderEffect,
  shaderParams,
  type ShaderKind,
} from '../../../webapp/src/components/ShaderEffect';
import { fadeShare, paramsAt } from '../common/reducer';
import type { Layer, Live, Param, Scene, Show } from '../common/show';

/**
 * A scene drawn: its 4 layers (effects from the church app's engine, or uploaded clips)
 * stacked with their opacity and blend. The same component draws the wall and the
 * console's monitors, so what the operator sees is what the wall shows.
 */

const LEVEL: Param[] = ['l1', 'l2', 'l3', 'l4'];

/** The faders' picture settings as one CSS filter (drawn by the graphics chip). */
export function filterFor(p: Record<Param, number>, gm: number, blurScale: number): string {
  const hue = (p.hue - 50) * 3.6;
  const sat = p.sat * 2;
  const con = 0.5 + p.con / 100;
  const bright = (p.shade / 85) * (gm / 100);
  const blur = p.blur * 0.3 * blurScale;
  return `hue-rotate(${hue.toFixed(1)}deg) saturate(${sat.toFixed(0)}%) contrast(${con.toFixed(2)}) brightness(${bright.toFixed(3)})${blur > 0.05 ? ` blur(${blur.toFixed(1)}px)` : ''}`;
}

/** The speed fader: 50 = as designed, 0 = still, 100 = twice as fast. */
export const speedOf = (p: Record<Param, number>, freeze: boolean) => (freeze ? 0 : p.speed / 50);

function VideoLayer({ src, rate }: { src: string; rate: number }) {
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = v.current;
    if (!el) return;
    if (rate <= 0.01) el.pause();
    else {
      el.playbackRate = Math.max(0.1, Math.min(4, rate));
      if (el.paused) void el.play().catch(() => undefined);
    }
  }, [rate]);
  return <video ref={v} src={src} autoPlay muted loop playsInline preload="auto" />;
}

function LayerView({
  show,
  layer,
  level,
  rate,
}: {
  show: Show;
  layer: Layer;
  level: number;
  rate: number;
}) {
  const s = layer.source;
  const opacity = (layer.opacity / 100) * (level / 100);
  if (!layer.on || opacity <= 0.002 || s.type === 'none') return null;
  const style: CSSProperties = { opacity, mixBlendMode: layer.blend };
  let body: React.ReactNode = null;
  if (s.type === 'effect' && SHADER_KINDS.has(s.kind)) {
    const params = shaderParams(s.kind as ShaderKind, { ...s.tune, colors: s.tune.colors });
    body = <ShaderEffect params={{ ...params, speed: params.speed * rate }} preview />;
  } else if (s.type === 'media') {
    const m = show.media.find((x) => x.id === s.id);
    if (!m) return null;
    body =
      m.type === 'video' ? (
        <VideoLayer src={`/media/${m.file}`} rate={rate} />
      ) : (
        <img src={`/media/${m.file}`} alt="" />
      );
  }
  return (
    <div className="layer living-bg" style={style}>
      {body}
    </div>
  );
}

export function ScenePicture({
  show,
  scene,
  params,
  freeze,
  style,
}: {
  show: Show;
  scene: Scene;
  params: Record<Param, number>;
  freeze: boolean;
  style?: CSSProperties;
}) {
  const rate = speedOf(params, freeze);
  return (
    <div className="picture" style={style}>
      {scene.layers.map((l, i) => (
        <LayerView key={i} show={show} layer={l} level={params[LEVEL[i]!]} rate={rate} />
      ))}
    </div>
  );
}

/**
 * What the wall shows at `now`: Program, with the scene it fades from underneath (or Next
 * coming in on the T-bar), the faders' filter on the whole, and the blackout over it.
 */
export function Wall({
  show,
  live,
  now,
  blurScale,
}: {
  show: Show;
  live: Live;
  now: number;
  blurScale: number;
}) {
  const p = paramsAt(show, live, now);
  const program = show.scenes.find((s) => s.id === live.program) ?? show.scenes[0]!;
  const k = fadeShare(live, now);
  const from = live.fade && k < 1 ? show.scenes.find((s) => s.id === live.fade!.from) : undefined;
  const tbar = !from && p.xfade > 0 ? show.scenes.find((s) => s.id === live.next) : undefined;
  return (
    <div className="picture" style={{ filter: filterFor(p, live.gm, blurScale) }}>
      {from ? (
        <>
          <ScenePicture
            key={`f-${from.id}`}
            show={show}
            scene={from}
            params={p}
            freeze={live.freeze}
          />
          <ScenePicture
            key={`p-${program.id}`}
            show={show}
            scene={program}
            params={p}
            freeze={live.freeze}
            style={{ opacity: k, background: 'transparent' }}
          />
        </>
      ) : (
        <>
          <ScenePicture
            key={`p-${program.id}`}
            show={show}
            scene={program}
            params={p}
            freeze={live.freeze}
          />
          {tbar && (
            <ScenePicture
              key={`n-${tbar.id}`}
              show={show}
              scene={tbar}
              params={p}
              freeze={live.freeze}
              style={{ opacity: p.xfade / 100, background: 'transparent' }}
            />
          )}
        </>
      )}
      <div className="black" style={{ opacity: live.blackout ? 1 : 0 }} />
    </div>
  );
}
