import { z } from 'zod';

/**
 * The show: everything the operator builds (scenes, faders, media, paired devices,
 * settings), saved on the PC. The live state (what is on the wall right now) is kept apart
 * and saved too, so a reboot comes back to the same picture.
 */

export const LAYERS = 4;
export const BLENDS = ['normal', 'screen', 'lighten', 'multiply', 'overlay'] as const;
/** What a fader moves. l1…l4 = a layer's level; xfade = the T-bar from Program to Next. */
export const PARAMS = [
  'hue',
  'sat',
  'con',
  'shade',
  'blur',
  'speed',
  'l1',
  'l2',
  'l3',
  'l4',
  'xfade',
] as const;
export type Param = (typeof PARAMS)[number];
/** Where a fader rests until moved (hue and speed in the middle = unchanged). */
export const PARAM_REST: Record<Param, number> = {
  hue: 50,
  sat: 50,
  con: 50,
  shade: 85,
  blur: 0,
  speed: 50,
  l1: 100,
  l2: 100,
  l3: 100,
  l4: 100,
  xfade: 0,
};
export const ROLES = ['operator', 'helper', 'output'] as const;
export type Role = (typeof ROLES)[number];
/** Buttons that hardware can press. */
export const BUTTONS = ['go', 'blackout', 'freeze', 'panic'] as const;
export type Button = (typeof BUTTONS)[number];

const id = z.string().regex(/^[\w-]{1,40}$/);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const name = z.string().max(60);
const pct = z.number().min(0).max(100);

export const tuneSchema = z.object({
  colors: z.array(hex).max(4).optional(),
  speed: z.number().min(0).max(4).optional(),
  size: z.number().min(0.2).max(4).optional(),
  strength: z.number().min(0).max(2).optional(),
  angle: z.number().min(-360).max(360).optional(),
  glow: z.number().min(0).max(1).optional(),
});
export type Tune = z.infer<typeof tuneSchema>;

export const sourceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({
    type: z.literal('effect'),
    kind: z.string().regex(/^[a-z0-9]{1,24}$/),
    tune: tuneSchema,
  }),
  z.object({ type: z.literal('media'), id }),
]);
export type Source = z.infer<typeof sourceSchema>;

export const layerSchema = z.object({
  source: sourceSchema,
  opacity: pct,
  blend: z.enum(BLENDS),
  on: z.boolean(),
});
export type Layer = z.infer<typeof layerSchema>;

export const sceneSchema = z.object({
  id,
  name,
  /** Fade into this scene, seconds. */
  fade: z.number().min(0).max(60),
  layers: z.array(layerSchema).length(LAYERS),
  /** Fader values this scene brings (by fader id); faders left out keep their place. */
  values: z.record(z.string(), pct),
});
export type Scene = z.infer<typeof sceneSchema>;

/** A MIDI control: a CC (fader) or a note (button) on a channel 1–16. */
export const midiRefSchema = z.object({
  type: z.enum(['cc', 'note']),
  ch: z.number().int().min(1).max(16),
  n: z.number().int().min(0).max(127),
});
export type MidiRef = z.infer<typeof midiRefSchema>;

export const faderSchema = z.object({
  id,
  /** Empty = the setting's own name in the chosen language. */
  name,
  param: z.enum(PARAMS),
  group: z.enum(['A', 'B']).nullable(),
  midi: midiRefSchema.nullable(),
  /** DMX channel within the stage's patch (1–512), or none. */
  dmx: z.number().int().min(1).max(512).nullable(),
});
export type Fader = z.infer<typeof faderSchema>;

export const mediaSchema = z.object({
  id,
  name: z.string().max(120),
  file: z.string().regex(/^[\w-]+\.(mp4|webm|mov|m4v|png|jpg|jpeg|webp)$/),
  type: z.enum(['video', 'image']),
  bytes: z.number().int().nonnegative(),
  added: z.number(),
});
export type Media = z.infer<typeof mediaSchema>;

export const deviceSchema = z.object({
  id,
  name,
  role: z.enum(ROLES),
  /** SHA-256 of the device's key, hex. The key itself is never kept. */
  keyHash: z.string().regex(/^[0-9a-f]{64}$/),
  added: z.number(),
  lastSeen: z.number().nullable(),
});
export type Device = z.infer<typeof deviceSchema>;

export const settingsSchema = z.object({
  lang: z.enum(['ru', 'en', 'lt']),
  output: z.object({
    width: z.number().int().min(64).max(8192),
    height: z.number().int().min(64).max(8192),
  }),
  dmx: z.object({
    enabled: z.boolean(),
    sacnUniverse: z.number().int().min(1).max(63999),
    artnetUniverse: z.number().int().min(0).max(32767),
    /** DMX channels of the buttons and the scene number (0 = not used). */
    scene: z.number().int().min(0).max(512),
    go: z.number().int().min(0).max(512),
    blackout: z.number().int().min(0).max(512),
    freeze: z.number().int().min(0).max(512),
    panic: z.number().int().min(0).max(512),
  }),
  /** MIDI notes / CCs of the buttons. */
  midiButtons: z.record(z.enum(BUTTONS), midiRefSchema.nullable()),
  /** The calm scene Panic goes to (null = blackout). */
  panicScene: id.nullable(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const showSchema = z.object({
  v: z.literal(1),
  scenes: z.array(sceneSchema).min(1).max(200),
  faders: z.array(faderSchema).max(32),
  media: z.array(mediaSchema).max(500),
  devices: z.array(deviceSchema).max(50),
  settings: settingsSchema,
});
export type Show = z.infer<typeof showSchema>;

export const fadeSchema = z.object({
  from: id,
  to: id,
  /** Fader values at the start of the fade (they glide to `values`). */
  fromValues: z.record(z.string(), pct),
  start: z.number(),
  dur: z.number().min(0),
});
export type Fade = z.infer<typeof fadeSchema>;

export const liveSchema = z.object({
  program: id,
  next: id,
  fade: fadeSchema.nullable(),
  values: z.record(z.string(), pct),
  groups: z.object({ A: pct, B: pct }),
  link: z.object({ A: z.boolean(), B: z.boolean() }),
  gm: pct,
  blackout: z.boolean(),
  freeze: z.boolean(),
});
export type Live = z.infer<typeof liveSchema>;

/** Everything a client may ask for. The core checks each against the sender's role. */
export const commandSchema = z.discriminatedUnion('c', [
  z.object({ c: z.literal('go') }),
  z.object({ c: z.literal('scene'), id }),
  z.object({ c: z.literal('next'), id }),
  z.object({ c: z.literal('blackout'), on: z.boolean().optional() }),
  z.object({ c: z.literal('freeze'), on: z.boolean().optional() }),
  z.object({ c: z.literal('panic') }),
  z.object({ c: z.literal('fader'), id, v: pct }),
  z.object({ c: z.literal('master'), g: z.enum(['A', 'B']), v: pct }),
  z.object({ c: z.literal('gm'), v: pct }),
  z.object({ c: z.literal('link'), g: z.enum(['A', 'B']), on: z.boolean() }),
  z.object({
    c: z.literal('layer'),
    scene: id,
    i: z
      .number()
      .int()
      .min(0)
      .max(LAYERS - 1),
    layer: layerSchema,
  }),
  z.object({ c: z.literal('sceneSave'), scene: sceneSchema }),
  z.object({ c: z.literal('sceneStore'), name }),
  z.object({ c: z.literal('sceneDelete'), id }),
  z.object({ c: z.literal('sceneMove'), id, by: z.number().int().min(-200).max(200) }),
  z.object({ c: z.literal('faderSave'), fader: faderSchema }),
  z.object({ c: z.literal('faderDelete'), id }),
  z.object({ c: z.literal('fadersReset') }),
  z.object({ c: z.literal('midiButton'), button: z.enum(BUTTONS), ref: midiRefSchema.nullable() }),
  z.object({ c: z.literal('mediaDelete'), id }),
  z.object({ c: z.literal('settings'), settings: settingsSchema }),
  z.object({
    c: z.literal('approve'),
    code: z.string().regex(/^\d{6}$/),
    role: z.enum(ROLES),
    name,
  }),
  z.object({ c: z.literal('deny'), code: z.string().regex(/^\d{6}$/) }),
  z.object({ c: z.literal('deviceRemove'), id }),
]);
export type Command = z.infer<typeof commandSchema>;

/** What a helper may do: play the show, never change it. */
export const HELPER_COMMANDS: ReadonlySet<Command['c']> = new Set([
  'go',
  'scene',
  'next',
  'blackout',
  'freeze',
  'panic',
]);

export function allowed(role: Role, c: Command['c']): boolean {
  if (role === 'operator') return true;
  if (role === 'helper') return HELPER_COMMANDS.has(c);
  return false;
}

/** A pairing request waiting for the operator (sent to operators only). */
export interface PairRequest {
  code: string;
  name: string;
  ip: string;
  created: number;
}

/** How the inputs and the wall are doing (shown in the console's header). */
export interface Status {
  dmx: {
    listening: boolean;
    error: string | null;
    lastPacket: number | null;
    source: string | null;
  };
  output: { fps: number; lastBeat: number | null; reloads: number };
  clients: { role: Role; name: string; ip: string; deviceId: string | null }[];
  /** Addresses tablets open to pair (this PC on the local network). */
  urls: string[];
  version: string;
}

/** What the core sends: the whole state (small), on every change. */
export interface StateMessage {
  t: 'state';
  show: Show;
  live: Live;
  status: Status;
  pairs: PairRequest[];
  now: number;
}
export type ServerMessage =
  | { t: 'hello'; role: Role; name: string; local: boolean }
  | StateMessage
  | { t: 'error'; msg: string }
  | { t: 'denied' };
export type ClientMessage =
  { t: 'auth'; key: string | null } | { t: 'cmd'; cmd: Command } | { t: 'beat'; fps: number };
