import { useEffect, useRef, useState } from 'react';
import type { MidiRef } from '../common/show';

/**
 * MIDI in the console window (Chrome / Electron's Web MIDI): a USB fader box, or grandMA2
 * onPC through a virtual cable (loopMIDI) on the same PC. Only the console on the PC itself
 * listens, so a tablet never doubles the moves.
 */

export interface MidiEvent {
  ref: MidiRef;
  /** 0…127 (note on = its velocity, note off = 0). */
  value: number;
}

export type MidiState = 'off' | 'unsupported' | 'none' | 'ready';

export const midiLabel = (r: MidiRef | null) =>
  r ? `${r.type === 'cc' ? 'CC' : 'Note'} ${r.n} · ch${r.ch}` : '';
export const sameRef = (a: MidiRef | null, b: MidiRef) =>
  !!a && a.type === b.type && a.ch === b.ch && a.n === b.n;

export function useMidi(enabled: boolean, onEvent: (e: MidiEvent) => void): MidiState {
  const [state, setState] = useState<MidiState>('off');
  const supported = 'requestMIDIAccess' in navigator;
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
  });
  useEffect(() => {
    if (!enabled) return;
    if (!supported) return;
    let access: MIDIAccess | null = null;
    let stopped = false;
    const listen = () => {
      if (!access) return;
      let n = 0;
      access.inputs.forEach((input) => {
        n++;
        input.onmidimessage = (m) => {
          const d = m.data;
          if (!d || d.length < 3) return;
          const kind = d[0]! & 0xf0;
          const ch = (d[0]! & 0x0f) + 1;
          if (kind === 0xb0) handler.current({ ref: { type: 'cc', ch, n: d[1]! }, value: d[2]! });
          else if (kind === 0x90)
            handler.current({ ref: { type: 'note', ch, n: d[1]! }, value: d[2]! });
          else if (kind === 0x80)
            handler.current({ ref: { type: 'note', ch, n: d[1]! }, value: 0 });
        };
      });
      setState(n ? 'ready' : 'none');
    };
    navigator
      .requestMIDIAccess({ sysex: false })
      .then((a) => {
        if (stopped) return;
        access = a;
        listen();
        // A box plugged in during the service is picked up at once.
        a.onstatechange = () => listen();
      })
      .catch(() => setState('unsupported'));
    return () => {
      stopped = true;
      access?.inputs.forEach((i) => (i.onmidimessage = null));
    };
  }, [enabled, supported]);
  return enabled && !supported ? 'unsupported' : state;
}
