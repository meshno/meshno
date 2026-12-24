import { describe, expect, it } from 'vitest';
import type { Story } from '../domain/first';
import { lengthOf, sceneAt, scenesOf } from './scenes';

const channel = { name: 'vestland', region: 'no-46', country: 'no' };
const bergen: Story = {
  home: 'no',
  found: ['no', 'no-vest', 'no-46'],
  channel,
};
const none: Story = { home: null, found: ['xa', 'xa-s'], channel: null };

describe('the steps of View this first (UI-64)', () => {
  it('plays five steps, long enough to follow', () => {
    for (const story of [bergen, none]) {
      const steps = scenesOf(story);
      expect(steps).toHaveLength(5);
      for (const scenes of steps) expect(lengthOf(scenes)).toBeGreaterThanOrEqual(6000);
    }
  });

  it('makes the default region the country’s, or leaves it empty (CHAN-48)', () => {
    expect(scenesOf(bergen)[2]?.map(({ tap }) => tap)).toEqual([
      'settings',
      undefined,
      undefined,
      'scope',
      'row no',
      undefined,
    ]);
    expect(scenesOf(bergen)[2]?.at(-1)).toMatchObject({ value: 'no', scroll: 'network' });
    expect(scenesOf(bergen)[1]?.at(-2)?.tap).toBe('add no');
    expect(scenesOf(bergen)[1]?.at(-1)).toMatchObject({ value: 'no', toast: true });
    expect(scenesOf(none)[2]?.map(({ value }) => value)).toEqual([undefined, null, null, null]);
    expect(scenesOf(none)[1]?.at(-1)?.tap).toBeUndefined();
  });

  it('adds the channel with its region, and goes back first by the default, then by the scope', () => {
    expect(scenesOf(bergen)[3]?.at(-1)).toMatchObject({ screen: 'channel', value: 'no-46' });
    expect(scenesOf(bergen)[4]?.map(({ tap }) => tap)).toEqual([
      'settings',
      undefined,
      undefined,
      'clear',
      undefined,
      'open vestland',
      'dots',
      'set scope',
      'dots',
      'clear scope',
      undefined,
    ]);
  });

  it('first goes through each row of the radio, lit, then saves it', () => {
    expect(scenesOf(bergen)[0]?.map(({ tap }) => tap)).toEqual([
      'settings',
      undefined,
      'preset',
      'frequency',
      'bandwidth',
      'spreading',
      'coding',
      'save',
      undefined,
    ]);
  });

  it('presses each ⋮ before its menu shows', () => {
    for (const scenes of scenesOf(bergen))
      for (const [i, scene] of scenes.entries())
        if (scene.menu) expect(scenes[i - 1]).toMatchObject({ screen: scene.screen, tap: 'dots' });
  });
});

describe('the scene at a time', () => {
  const scenes = scenesOf(bergen)[1] ?? [];

  it('gives the time into the scene, and counts a screen shown again in place as one', () => {
    expect(sceneAt(scenes, 0)).toMatchObject({ at: 0, screen: 0 });
    // The menu opens on the same screen: it changes in place.
    expect(sceneAt(scenes, 1400)).toMatchObject({ scene: { menu: true }, at: 100, screen: 0 });
    expect(sceneAt(scenes, 2700)).toMatchObject({ scene: { screen: 'tools' }, screen: 2 });
    // Discover Regions is one page: the wait and the results come in place, not as a new page.
    expect(sceneAt(scenes, 4500)).toMatchObject({ scene: { screen: 'empty' }, screen: 3 });
    expect(sceneAt(scenes, 6000)).toMatchObject({ scene: { screen: 'discovering' }, screen: 3 });
    expect(sceneAt(scenes, 7000)).toMatchObject({ scene: { grows: true }, screen: 3 });
    expect(sceneAt(scenes, 9500)).toMatchObject({ scene: { tap: 'add no' }, screen: 3 });
    expect(sceneAt(scenes, 11000)).toMatchObject({ scene: { toast: true }, screen: 3 });
  });

  it('holds the last scene at its start past the end, and when still (UI-15)', () => {
    const last = { scene: scenes.at(-1), at: 0, screen: 3 };
    expect(sceneAt(scenes, 99_999)).toEqual(last);
    expect(sceneAt(scenes, 0, true)).toEqual(last);
  });
});
