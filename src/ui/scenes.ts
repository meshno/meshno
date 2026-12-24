// The MeshCore app's screens that each step of `View this first` plays (UI-64), every one on the
// way and each menu pressed, as screenshots of the app show them.
import type { Story } from '../domain/first';

type Screen =
  | 'home'
  | 'tools'
  | 'empty'
  | 'discovering'
  | 'list'
  | 'settings'
  | 'select'
  | 'add'
  | 'scan'
  | 'create'
  | 'channel';

export interface Scene {
  screen: Screen;
  ms: number;
  /** What is pressed at the end of it. */
  tap?: string;
  /** The regions found come in one by one. */
  grows?: boolean;
  /** Default Region Scope, the ticked region, the channel's region, or the region added. */
  value?: string | null;
  /** Settings scrolled down to its radio, or further to Network Settings. */
  scroll?: 'radio' | 'network';
  /** What it names is lit the whole scene, not pressed at its end. */
  isLit?: boolean;
  /** Its ⋮ menu is open. */
  menu?: boolean;
  toast?: boolean;
}

/** The country's radio and settings, as the drawn Settings show them. */
export interface Radio {
  name: string;
  frequency: number;
  bandwidth: number;
  spreadingFactor: number;
  codingRate: number;
  txPower: number;
  pathHashMode: number;
}

/** A press: long enough to see the finger, then what it opens. */
const PRESS = 1300;

/** The five steps: the radio, check, make the default, add the channels, go back. */
export function scenesOf({ home, channel }: Story): Scene[][] {
  // Each row of the radio in turn, then saved.
  const radio: Scene[] = [
    { screen: 'home', ms: PRESS, tap: 'settings' },
    { screen: 'settings', ms: 1000 },
    ...['preset', 'frequency', 'bandwidth', 'spreading', 'coding'].map((row): Scene => ({
      screen: 'settings',
      ms: 1100,
      scroll: 'radio',
      tap: row,
      isLit: true,
    })),
    { screen: 'settings', ms: PRESS, scroll: 'radio', tap: 'save' },
    { screen: 'home', ms: 1000 },
  ];
  const check: Scene[] = [
    { screen: 'home', ms: PRESS, tap: 'dots' },
    { screen: 'home', ms: PRESS, menu: true, tap: 'tools' },
    { screen: 'tools', ms: PRESS, tap: 'discover' },
    { screen: 'empty', ms: PRESS, tap: 'button' },
    { screen: 'discovering', ms: 1200 },
    { screen: 'list', ms: 2400, grows: true },
    ...(home
      ? ([
          { screen: 'list', ms: 1600, tap: `add ${home}` },
          // Added: a ✓ in its row, and the app's toast.
          { screen: 'list', ms: 2200, value: home, toast: true },
        ] satisfies Scene[])
      : [{ screen: 'list', ms: 2000 } satisfies Scene]),
  ];
  /** From the channel list, by the gear, down to Network Settings. */
  const toSettings = (value: string | null): Scene[] => [
    { screen: 'home', ms: PRESS, tap: 'settings' },
    { screen: 'settings', ms: 900, value },
    { screen: 'settings', ms: 1500, value, scroll: 'network' },
  ];
  const make: Scene[] = home
    ? [
        ...toSettings(null),
        { screen: 'settings', ms: PRESS, value: null, scroll: 'network', tap: 'scope' },
        { screen: 'select', ms: 2000, value: null, tap: `row ${home}` },
        { screen: 'settings', ms: 3000, value: home, scroll: 'network' },
      ]
    : [...toSettings(null), { screen: 'settings', ms: 3600, value: null, scroll: 'network' }];
  const add: Scene[] = channel
    ? [
        { screen: 'home', ms: PRESS, tap: 'dots' },
        { screen: 'home', ms: PRESS, menu: true, tap: 'add channel' },
        { screen: 'add', ms: PRESS, tap: 'scan' },
        { screen: 'scan', ms: 1800 },
        { screen: 'create', ms: 2000, value: channel.region, tap: 'submit' },
        { screen: 'channel', ms: 2400, value: channel.region, toast: true },
      ]
    : [
        { screen: 'home', ms: PRESS, tap: 'dots' },
        { screen: 'home', ms: PRESS, menu: true, tap: 'add channel' },
        { screen: 'add', ms: 3400, tap: 'scan' },
      ];
  const clearDefault: Scene[] = home
    ? [
        ...toSettings(home),
        { screen: 'settings', ms: PRESS, value: home, scroll: 'network', tap: 'clear' },
        { screen: 'settings', ms: 1200, value: null, scroll: 'network' },
      ]
    : [];
  const clearScope: Scene[] = channel
    ? [
        { screen: 'home', ms: PRESS, value: channel.region, tap: `open ${channel.name}` },
        { screen: 'channel', ms: PRESS, value: channel.region, tap: 'dots' },
        { screen: 'channel', ms: PRESS, value: channel.region, menu: true, tap: 'set scope' },
        { screen: 'select', ms: PRESS, value: channel.region, tap: 'dots' },
        { screen: 'select', ms: PRESS, value: channel.region, menu: true, tap: 'clear scope' },
        { screen: 'channel', ms: 1800, value: null },
      ]
    : [];
  const back = [...clearDefault, ...clearScope];
  return [
    radio,
    check,
    make,
    add,
    back.length > 0
      ? back
      : [...toSettings(null), { screen: 'settings', ms: 3600, scroll: 'network' }],
  ];
}

export const lengthOf = (scenes: Scene[]): number => scenes.reduce((sum, { ms }) => sum + ms, 0);

export interface Now {
  scene: Scene;
  /** Time into the scene, in ms. */
  at: number;
  /** Which screen is shown: a new one slides in, the same one changes in place. */
  screen: number;
}

/** Discover Regions is one page: the button, the wait and the results change in place. */
const pageOf = (screen: Screen | undefined): string =>
  screen === 'empty' || screen === 'discovering' || screen === 'list' ? 'discover' : String(screen);

/** The scene at a time into the step; past its end, or when still, its last, at its start. */
export function sceneAt(scenes: Scene[], at: number, isStill = false): Now {
  let start = 0;
  let screen = 0;
  for (const [index, scene] of scenes.entries()) {
    if (index > 0 && pageOf(scenes[index - 1]?.screen) !== pageOf(scene.screen)) screen = index;
    const isLast = index === scenes.length - 1;
    if (isLast && (isStill || at >= start + scene.ms)) return { scene, at: 0, screen };
    if (!isStill && at < start + scene.ms) return { scene, at: at - start, screen };
    start += scene.ms;
  }
  throw new Error('a step without scenes');
}
