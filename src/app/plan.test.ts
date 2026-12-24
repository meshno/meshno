import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { loader, plan } from './plan.svelte';

const bryggen = { lat: 60.3975, lon: 5.3245 };
const oslo = { lat: 59.9139, lon: 10.7522 };
const london = { lat: 51.5, lon: -0.12 };

let isDown = false;

beforeEach(() => {
  isDown = false;
  vi.stubGlobal('history', { pushState: () => undefined });
  vi.stubGlobal('fetch', (path: string) => {
    if (isDown) return Promise.reject(new Error('down'));
    const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
    return Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(text) as unknown) });
  });
  plan.startOver();
});

describe('the place', () => {
  it('is put with its regions and name', async () => {
    expect(await plan.put(bryggen)).toBe(true);
    expect(plan.regions.map(({ name }) => name)).toContain('no-4601');
    expect(plan.name?.name).toBe('NO-5003 Bergenhus');
  });

  it('leads a repeater to its place, and a companion to its channels', () => {
    expect(plan.firstStep).toBe('place');
    plan.task = 'companion';
    expect(plan.firstStep).toBe('channels');
  });

  it('takes the place from a repeater to a companion’s channels (UI-20)', async () => {
    plan.chooseTask('repeater');
    plan.go('find');
    await plan.put(bryggen);
    plan.go(plan.firstStep);
    expect(plan.step).toBe('place');
    plan.chooseTask('companion');
    expect(plan.step).toBe('channels');
    expect(plan.place).toEqual(bryggen);
  });

  it('starts a new repeater from its search, without the companion’s place (UI-20)', async () => {
    plan.chooseTask('companion');
    plan.go('find');
    await plan.put(bryggen);
    plan.go(plan.firstStep);
    expect(plan.step).toBe('channels');
    plan.chooseTask('repeater');
    expect([plan.step, plan.place, plan.location]).toEqual(['find', null, null]);
  });

  it('is not put where it is refused, and the one before stays (MAP-24)', async () => {
    expect(await plan.put(london)).toBe(false);
    expect([plan.place, plan.isRefused, plan.location]).toEqual([null, true, null]);
    await plan.put(bryggen);
    expect(plan.isRefused).toBe(false);
    expect(await plan.put(london)).toBe(false);
    expect(plan.place).toEqual(bryggen);
    expect(plan.location?.home.code).toBe('4601');
  });

  it('is the last one asked for', async () => {
    const [first, second] = await Promise.all([plan.put(bryggen), plan.put(oslo)]);
    expect([first, second]).toEqual([false, true]);
    expect(plan.place).toEqual(oslo);
  });

  it('that could not be loaded is said, and not put', async () => {
    isDown = true;
    // Not asked for by another test, as what came once is kept.
    expect(await plan.put({ lat: 56.0, lon: 14.15 })).toBe(false);
    expect([plan.failed, plan.place, plan.loading]).toEqual([true, null, false]);
  });
});

describe('what the user typed', () => {
  it('stays when the place moves; a suggestion does not (CTRY-54)', async () => {
    await plan.put(bryggen);
    const suggested = plan.part;
    await plan.put(oslo);
    expect(plan.part).not.toBe(suggested);
    plan.typed = 'Utsikten';
    await plan.put(bryggen);
    expect(plan.name?.name).toBe('NO-5003 Utsikten');
  });

  it('is gone for the next device (UI-56, ZONE-54)', async () => {
    await plan.put(bryggen);
    plan.typed = 'x';
    plan.custom = ['club'];
    plan.adminPassword = 'secret';
    await plan.setLimits({ border: 100 });
    plan.startOver();
    expect([plan.place, plan.typed, plan.custom, plan.adminPassword, plan.limits]).toEqual([
      null,
      null,
      [],
      '',
      {},
    ]);
    expect(plan.step).toBe('start');
  });
});

describe('while files load (ZONE-68)', () => {
  it('gives no regions or commands for limits the site was not loaded for', async () => {
    await plan.put(bryggen);
    const loading = plan.setLimits({ border: 300 });
    expect([plan.isReady, plan.regions]).toEqual([false, []]);
    await loading;
    expect(plan.isReady).toBe(true);
    expect(plan.regions).not.toEqual([]);
  });

  it('gives none when they did not come', async () => {
    await plan.put(bryggen);
    vi.spyOn(loader, 'siteFor').mockRejectedValueOnce(new Error('down'));
    await plan.setLimits({ border: 287 });
    expect([plan.failed, plan.isReady]).toEqual([true, false]);
  });
});

it('puts no place asked for before starting over', async () => {
  const putting = plan.put(bryggen);
  plan.startOver();
  expect(await putting).toBe(false);
  expect([plan.place, plan.step, plan.loading]).toEqual([null, 'start', false]);
});

it('shows no step that needs a place without one', () => {
  plan.show('regions');
  expect(plan.step).toBe('find');
});
