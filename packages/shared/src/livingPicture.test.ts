import { describe, expect, it } from 'vitest';
import { gradeValues, livingPictureInputSchema, loopCycles } from './livingPicture';

describe('living pictures', () => {
  it('repeats every motion a whole number of times in the loop', () => {
    expect(loopCycles(0.4, 1, 30)).toBe(12);
    expect(loopCycles(0.4, 0.5, 30)).toBe(6);
    // Never stands still: at least once a loop.
    expect(loopCycles(0.01, 0.25, 10)).toBe(1);
    expect(Number.isInteger(loopCycles(1.37, 1.3, 17))).toBe(true);
  });

  it('fills an effect with its defaults', () => {
    const doc = livingPictureInputSchema.parse({
      name: 'Night',
      pictureId: null,
      width: 2000,
      height: 640,
      seconds: 30,
      fps: 30,
      effects: [{ id: 'a', kind: 'fire', area: { x: 0.4, y: 0.4, w: 0.2, h: 0.3 } }],
      grade: {},
    });
    expect(doc.effects[0]).toMatchObject({ strength: 1, speed: 1, off: false, filter: 'any' });
    expect(doc.grade.preset).toBe('none');
    expect(doc.variants).toEqual([]);
  });

  it('adds own fine-tuning to a grade preset, within limits', () => {
    const g = gradeValues({
      preset: 'golden',
      exposure: 0,
      contrast: 0,
      saturation: 0,
      warmth: 0.9,
    });
    expect(g.warmth).toBe(1);
    expect(g.vignette).toBeGreaterThan(0);
  });
});
