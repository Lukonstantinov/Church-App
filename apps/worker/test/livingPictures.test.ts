import { describe, expect, it } from 'vitest';
import type { SavedLivingPicture } from '@church/shared';
import { ADMIN, api, apiJson, fakeUser } from './helpers';

const doc = (name: string, pictureId: number | null = null) => ({
  name,
  pictureId,
  width: 2000,
  height: 640,
  seconds: 30,
  fps: 30,
  effects: [
    { id: 'f', kind: 'fire', area: { x: 0.4, y: 0.5, w: 0.15, h: 0.3 }, speed: 0.5 },
    { id: 's', kind: 'twinkle', area: { x: 0, y: 0, w: 1, h: 0.4 }, filter: 'cool' },
  ],
  grade: { preset: 'golden' },
  variants: ['night', 'film'],
});

// A 1×1 PNG.
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  ),
  (ch) => ch.charCodeAt(0),
);

describe('living pictures', () => {
  it('keeps the picture, saves, lists, changes and deletes; others may not', async () => {
    const pic = await apiJson<{ id: number; url: string }>('/api/living-pictures/picture', {
      method: 'POST',
      user: ADMIN,
      body: PNG,
      headers: { 'content-type': 'image/png' },
    });
    expect(pic.id).toBeGreaterThan(0);
    const saved = await apiJson<SavedLivingPicture>('/api/living-pictures', {
      method: 'POST',
      user: ADMIN,
      json: doc('Ночь у костра', pic.id),
    });
    expect(saved.mine).toBe(true);
    expect(saved.pictureUrl).toContain(`/media/m/${pic.id}?`);
    expect(saved.effects[0]).toMatchObject({ kind: 'fire', speed: 0.5, strength: 1 });
    expect(saved.variants).toEqual(['night', 'film']);

    const changed = await apiJson<SavedLivingPicture>(`/api/living-pictures/${saved.id}`, {
      method: 'PUT',
      user: ADMIN,
      json: { ...doc('Ночь 2', pic.id), effects: [] },
    });
    expect(changed.name).toBe('Ночь 2');
    expect(changed.effects).toHaveLength(0);
    const list = await apiJson<SavedLivingPicture[]>('/api/living-pictures', { user: ADMIN });
    expect(list.map((x) => x.name)).toEqual(['Ночь 2']);

    // A picture that doesn't exist, or a speed out of range: refused.
    expect(
      (await api('/api/living-pictures', { method: 'POST', user: ADMIN, json: doc('x', 99999) }))
        .status,
    ).toBe(400);
    const tooFast = doc('x');
    tooFast.effects[0]!.speed = 9;
    expect(
      (await api('/api/living-pictures', { method: 'POST', user: ADMIN, json: tooFast })).status,
    ).toBe(400);

    // Someone without the design right sees nothing and can't save or upload.
    const stranger = fakeUser('Гость');
    expect((await api('/api/living-pictures', { user: stranger })).status).toBe(403);
    expect(
      (
        await api('/api/living-pictures/picture', {
          method: 'POST',
          user: stranger,
          body: PNG,
          headers: { 'content-type': 'image/png' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await api(`/api/living-pictures/${saved.id}`, { method: 'DELETE', user: stranger })).status,
    ).toBe(403);

    expect(
      (await api(`/api/living-pictures/${saved.id}`, { method: 'DELETE', user: ADMIN })).status,
    ).toBe(200);
    expect(await apiJson('/api/living-pictures', { user: ADMIN })).toEqual([]);
  });
});
