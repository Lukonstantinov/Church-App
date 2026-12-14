import {
  LAYERS,
  PARAM_REST,
  type Command,
  type Fader,
  type Layer,
  type Live,
  type Param,
  type Scene,
  type Show,
  type Tune,
} from './show';
import { stageText, type StageLang } from './i18n';

/**
 * Every change to the show and the live state goes through `apply`: a pure function (no
 * clock, no disk, no network), so it is tested on its own and the core, the tests and any
 * future tool all agree on what a command does.
 */

const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x * 10) / 10));
const empty = (): Layer => ({ source: { type: 'none' }, opacity: 100, blend: 'screen', on: false });

function effect(kind: string, opacity: number, blend: Layer['blend'], tune: Tune = {}): Layer {
  return { source: { type: 'effect', kind, tune }, opacity, blend, on: true };
}

function layers(...ls: Layer[]): Layer[] {
  const out = ls.slice(0, LAYERS);
  while (out.length < LAYERS) out.push(empty());
  return out;
}

export function defaultFaders(): Fader[] {
  const f = (id: string, param: Param, group: Fader['group'], dmx: number): Fader => ({
    id,
    name: '',
    param,
    group,
    midi: null,
    dmx,
  });
  return [
    f('hue', 'hue', 'A', 1),
    f('sat', 'sat', 'A', 2),
    f('con', 'con', 'A', 3),
    f('shade', 'shade', 'B', 4),
    f('blur', 'blur', 'B', 5),
    f('l2', 'l2', 'B', 6),
    f('speed', 'speed', null, 7),
    f('xfade', 'xfade', null, 8),
  ];
}

/** A first show to start from: five scenes built from the app's effects. */
export function defaultShow(lang: StageLang = 'ru'): Show {
  const n = stageText(lang).defaults;
  const scene = (
    id: string,
    name: string,
    fade: number,
    ls: Layer[],
    values: Record<string, number> = {},
  ): Scene => ({
    id,
    name,
    fade,
    layers: layers(...ls),
    values,
  });
  return {
    v: 1,
    scenes: [
      scene(
        'walkin',
        n.walkin,
        5,
        [effect('overflow', 100, 'normal'), effect('presence', 60, 'screen')],
        { shade: 70 },
      ),
      scene(
        'worship',
        n.worship,
        3,
        [effect('overflow', 100, 'normal'), effect('lightwave', 80, 'screen')],
        { shade: 90, speed: 60 },
      ),
      scene(
        'prayer',
        n.prayer,
        6,
        [
          effect('smokeveil', 100, 'normal', {
            colors: ['#1a0d05', '#7a3a10', '#e0903a', '#ffd9a0'],
          }),
          effect('crossglow', 70, 'screen'),
        ],
        { shade: 55, speed: 35 },
      ),
      scene('sermon', n.sermon, 4, [effect('silk', 100, 'normal', { speed: 0.5 })], {
        shade: 45,
        speed: 30,
      }),
      scene(
        'altar',
        n.altar,
        8,
        [effect('crossgold', 100, 'normal'), effect('golddust', 60, 'screen')],
        { shade: 80 },
      ),
    ],
    faders: defaultFaders(),
    media: [],
    devices: [],
    settings: {
      lang,
      output: { width: 2000, height: 640 },
      dmx: {
        enabled: true,
        sacnUniverse: 12,
        artnetUniverse: 11,
        scene: 12,
        go: 13,
        blackout: 14,
        freeze: 15,
        panic: 16,
      },
      midiButtons: { go: null, blackout: null, freeze: null, panic: null },
      panicScene: 'sermon',
    },
  };
}

export function restValues(faders: Fader[]): Record<string, number> {
  return Object.fromEntries(faders.map((f) => [f.id, PARAM_REST[f.param]]));
}

export function defaultLive(show: Show): Live {
  const first = show.scenes[0]!;
  return {
    program: first.id,
    next: (show.scenes[1] ?? first).id,
    fade: null,
    values: { ...restValues(show.faders), ...first.values },
    groups: { A: 50, B: 50 },
    link: { A: true, B: true },
    gm: 100,
    blackout: false,
    freeze: false,
  };
}

/** Eased 0…1 share of a fade at `now` (1 = done or no fade). */
export function fadeShare(live: Live, now: number): number {
  const f = live.fade;
  if (!f) return 1;
  if (f.dur <= 0) return 1;
  const x = Math.max(0, Math.min(1, (now - f.start) / (f.dur * 1000)));
  return x * x * (3 - 2 * x);
}

/** Fader values as they are at `now` (gliding during a fade). */
export function valuesAt(live: Live, now: number): Record<string, number> {
  const k = fadeShare(live, now);
  if (k >= 1 || !live.fade) return live.values;
  const from = live.fade.fromValues;
  const out: Record<string, number> = {};
  for (const [id, v] of Object.entries(live.values)) {
    const a = from[id] ?? v;
    out[id] = a + (v - a) * k;
  }
  return out;
}

/** The picture settings the faders make, by setting (the first fader of each counts). */
export function paramsAt(show: Show, live: Live, now: number): Record<Param, number> {
  const vals = valuesAt(live, now);
  const out = { ...PARAM_REST };
  const seen = new Set<Param>();
  for (const f of show.faders) {
    if (seen.has(f.param)) continue;
    seen.add(f.param);
    out[f.param] = vals[f.id] ?? PARAM_REST[f.param];
  }
  return out;
}

/** A finished fade is dropped (the core calls this before each command and when one ends). */
export function settle(live: Live, now: number): Live {
  if (live.fade && fadeShare(live, now) >= 1) return { ...live, fade: null };
  return live;
}

function after(show: Show, id: string): string {
  const i = show.scenes.findIndex((s) => s.id === id);
  return show.scenes[(i + 1) % show.scenes.length]!.id;
}

function goTo(show: Show, live: Live, id: string, now: number, fade?: number): Live {
  const target = show.scenes.find((s) => s.id === id);
  if (!target) return live;
  const fromValues = valuesAt(live, now);
  const values = { ...live.values, ...pick(target.values, show.faders) };
  for (const f of show.faders) if (f.param === 'xfade') values[f.id] = 0;
  const dur = fade ?? target.fade;
  return {
    ...live,
    program: id,
    next: after(show, id),
    values,
    fade:
      dur > 0 && live.program !== id
        ? { from: live.program, to: id, fromValues, start: now, dur }
        : null,
    blackout: false,
  };
}

/** Only values of faders that exist. */
function pick(values: Record<string, number>, faders: Fader[]): Record<string, number> {
  const ids = new Set(faders.map((f) => f.id));
  return Object.fromEntries(Object.entries(values).filter(([k]) => ids.has(k)));
}

function uniqueId(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  const stem =
    base
      .toLowerCase()
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'scene';
  if (!set.has(stem)) return stem;
  for (let n = 2; ; n++) if (!set.has(`${stem}-${n}`)) return `${stem}-${n}`;
}

export interface Result {
  show: Show;
  live: Live;
  /** Whether the show (saved, rarely changing) changed, not only the live state. */
  showChanged: boolean;
}

/**
 * One command applied. Unknown ids are ignored (a stale client), never an error that could
 * stop a service. Pairing (approve / deny) is handled by the core: it needs the secrets.
 */
export function apply(show: Show, live0: Live, cmd: Command, now: number): Result {
  let live = settle(live0, now);
  const same = (l: Live): Result => ({ show, live: l, showChanged: false });
  const changed = (s: Show, l: Live = live): Result => ({ show: s, live: l, showChanged: true });
  switch (cmd.c) {
    case 'go':
      return same(goTo(show, live, live.next, now));
    case 'scene':
      return same(goTo(show, live, cmd.id, now));
    case 'next':
      return show.scenes.some((s) => s.id === cmd.id)
        ? same({ ...live, next: cmd.id })
        : same(live);
    case 'blackout':
      return same({ ...live, blackout: cmd.on ?? !live.blackout });
    case 'freeze':
      return same({ ...live, freeze: cmd.on ?? !live.freeze });
    case 'panic': {
      const id = show.settings.panicScene;
      live = { ...live, freeze: false };
      if (!id || !show.scenes.some((s) => s.id === id)) return same({ ...live, blackout: true });
      return same(goTo(show, live, id, now, 1));
    }
    case 'fader': {
      const f = show.faders.find((x) => x.id === cmd.id);
      if (!f) return same(live);
      if (f.param === 'xfade' && cmd.v >= 100) {
        // The T-bar all the way: Next becomes Program at once.
        const l = goTo(show, live, live.next, now, 0);
        return same({ ...l, values: { ...l.values, [f.id]: 0 } });
      }
      const values = { ...live.values, [f.id]: clamp(cmd.v) };
      const d = cmd.v - (live.values[f.id] ?? cmd.v);
      if (f.group && live.link[f.group])
        for (const o of show.faders)
          if (o.id !== f.id && o.group === f.group) values[o.id] = clamp((values[o.id] ?? 50) + d);
      return same({ ...live, values });
    }
    case 'master': {
      const d = cmd.v - live.groups[cmd.g];
      const values = { ...live.values };
      for (const o of show.faders)
        if (o.group === cmd.g) values[o.id] = clamp((values[o.id] ?? 50) + d);
      return same({ ...live, values, groups: { ...live.groups, [cmd.g]: cmd.v } });
    }
    case 'gm':
      return same({ ...live, gm: clamp(cmd.v) });
    case 'link':
      return same({ ...live, link: { ...live.link, [cmd.g]: cmd.on } });
    case 'layer': {
      const scenes = show.scenes.map((s) =>
        s.id === cmd.scene
          ? { ...s, layers: s.layers.map((l, i) => (i === cmd.i ? cmd.layer : l)) }
          : s,
      );
      return changed({ ...show, scenes });
    }
    case 'sceneSave': {
      const has = show.scenes.some((s) => s.id === cmd.scene.id);
      const scene = { ...cmd.scene, values: pick(cmd.scene.values, show.faders) };
      const scenes = has
        ? show.scenes.map((s) => (s.id === scene.id ? scene : s))
        : [...show.scenes, scene];
      if (scenes.length > 200) return same(live);
      return changed({ ...show, scenes });
    }
    case 'sceneStore': {
      if (show.scenes.length >= 200) return same(live);
      const prog = show.scenes.find((s) => s.id === live.program)!;
      const vals = valuesAt(live, now);
      const scene: Scene = {
        id: uniqueId(
          cmd.name || 'scene',
          show.scenes.map((s) => s.id),
        ),
        name: cmd.name || prog.name,
        fade: prog.fade,
        layers: prog.layers.map((l) => ({ ...l })),
        values: Object.fromEntries(
          show.faders
            .filter((f) => f.param !== 'xfade')
            .map((f) => [f.id, Math.round(vals[f.id] ?? PARAM_REST[f.param])]),
        ),
      };
      return changed({ ...show, scenes: [...show.scenes, scene] }, { ...live, next: scene.id });
    }
    case 'sceneDelete': {
      if (show.scenes.length <= 1 || !show.scenes.some((s) => s.id === cmd.id)) return same(live);
      const scenes = show.scenes.filter((s) => s.id !== cmd.id);
      const s2 = { ...show, scenes };
      let l = live;
      if (l.program === cmd.id) l = { ...l, program: scenes[0]!.id, fade: null };
      if (l.next === cmd.id || l.next === l.program) l = { ...l, next: after(s2, l.program) };
      const settings =
        show.settings.panicScene === cmd.id
          ? { ...show.settings, panicScene: null }
          : show.settings;
      return changed({ ...s2, settings }, l);
    }
    case 'sceneMove': {
      const i = show.scenes.findIndex((s) => s.id === cmd.id);
      if (i < 0) return same(live);
      const j = Math.max(0, Math.min(show.scenes.length - 1, i + cmd.by));
      const scenes = [...show.scenes];
      const [s] = scenes.splice(i, 1);
      scenes.splice(j, 0, s!);
      return changed(
        { ...show, scenes },
        { ...live, next: after({ ...show, scenes }, live.program) },
      );
    }
    case 'faderSave': {
      const has = show.faders.some((f) => f.id === cmd.fader.id);
      if (!has && show.faders.length >= 32) return same(live);
      const faders = has
        ? show.faders.map((f) => (f.id === cmd.fader.id ? cmd.fader : f))
        : [...show.faders, cmd.fader];
      const values = { ...live.values };
      if (!has || show.faders.find((f) => f.id === cmd.fader.id)?.param !== cmd.fader.param)
        values[cmd.fader.id] = PARAM_REST[cmd.fader.param];
      return changed({ ...show, faders }, { ...live, values });
    }
    case 'faderDelete': {
      const faders = show.faders.filter((f) => f.id !== cmd.id);
      const values = { ...live.values };
      delete values[cmd.id];
      return changed({ ...show, faders }, { ...live, values });
    }
    case 'fadersReset': {
      const faders = defaultFaders();
      return changed({ ...show, faders }, { ...live, values: restValues(faders) });
    }
    case 'midiButton':
      return changed({
        ...show,
        settings: {
          ...show.settings,
          midiButtons: { ...show.settings.midiButtons, [cmd.button]: cmd.ref },
        },
      });
    case 'mediaDelete': {
      const none: Layer['source'] = { type: 'none' };
      const scenes = show.scenes.map((s) => ({
        ...s,
        layers: s.layers.map((l) =>
          l.source.type === 'media' && l.source.id === cmd.id
            ? { ...l, source: none, on: false }
            : l,
        ),
      }));
      return changed({ ...show, scenes, media: show.media.filter((m) => m.id !== cmd.id) });
    }
    case 'settings':
      return changed({ ...show, settings: cmd.settings });
    case 'deviceRemove':
      return changed({ ...show, devices: show.devices.filter((d) => d.id !== cmd.id) });
    case 'approve':
    case 'deny':
      return same(live);
  }
}
