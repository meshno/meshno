// The icons of the MeshCore app's screens in `View this first` (UI-64), drawn for MeshNO in the
// manner of the app's, on a 24 px grid. `fill` ones are filled; the rest are drawn with a line.

/** A wheel of eight square teeth with a hole, as a settings gear. */
function gear(): string {
  const TEETH = 8;
  const [outer, root, hole] = [10.5, 7.6, 3.2];
  const at = (r: number, a: number): string =>
    `${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`;
  const step = (2 * Math.PI) / TEETH;
  const points: string[] = [];
  for (let i = 0; i < TEETH; i++) {
    const a = i * step - Math.PI / 2;
    // A tooth takes 0.6 of its step at the root and 0.36 at its tip.
    points.push(at(root, a - step * 0.3), at(outer, a - step * 0.18), at(outer, a + step * 0.18));
    points.push(at(root, a + step * 0.3));
  }
  const wheel = `M${points.join('L')}Z`;
  const ring = `M${String(12 - hole)} 12a${String(hole)} ${String(hole)} 0 1 0 ${String(2 * hole)} 0a${String(hole)} ${String(hole)} 0 1 0 ${String(-2 * hole)} 0Z`;
  return wheel + ring;
}

export interface Icon {
  d: string;
  fill?: boolean;
}

export const ICONS = {
  gear: { d: gear(), fill: true },
  more: {
    d: 'M12 4.2a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8ZM12 10.1a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8ZM12 16a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8Z',
    fill: true,
  },
  chevronLeft: { d: 'M15.5 4 7.5 12l8 8' },
  arrowBack: { d: 'M20 12H5M11.5 5 4.5 12l7 7' },
  check: { d: 'M4 12.5 9.2 17.7 20 6.8' },
  close: { d: 'M5.5 5.5l13 13M18.5 5.5l-13 13' },
  plus: { d: 'M12 4.5v15M4.5 12h15' },
  search: { d: 'M10.2 3.8a6.4 6.4 0 1 0 0 12.8 6.4 6.4 0 0 0 0-12.8ZM15 15l5.2 5.2' },
  filter: { d: 'M3.5 4.5h17l-6.6 8v6.8l-3.8-1.9v-4.9Z', fill: true },
  broadcast: {
    d: 'M12 10.3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4ZM8.3 8.3a5.2 5.2 0 0 0 0 7.4M15.7 8.3a5.2 5.2 0 0 1 0 7.4M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8',
  },
  hash: { d: 'M9.5 3.5 7.8 20.5M16.2 3.5l-1.7 17M4.5 8.8h16M3.8 15.2h16' },
  info: { d: 'M12 2.8a9.2 9.2 0 1 0 0 18.4 9.2 9.2 0 0 0 0-18.4ZM12 10.8v6M12 7.2v.6' },
  triangle: { d: 'M9.5 6.5 15 12l-5.5 5.5Z', fill: true },
  // Discover Regions' own: an arrow down and turned right.
  turn: { d: 'M6 4v9.5h12.5M14.5 9.5l4 4-4 4' },
  radar: {
    d: 'M12 3.5a8.5 8.5 0 1 0 8.5 8.5M12 7.8a4.2 4.2 0 1 0 4.2 4.2M12 10.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8ZM12 12l7-7',
  },
  trace: { d: 'M12 21v-7M12 14 6 6.5M12 14l6-7.5M4.5 9V5.5H8M19.5 9V5.5H16' },
  map: { d: 'M3.5 6.2 9 4l6 2.2L20.5 4v13.8L15 20l-6-2.2-5.5 2.2ZM9 4v13.8M15 6.2V20' },
  antenna: {
    d: 'M12 9.5 8 20.5M12 9.5l4 11M9.4 16.5h5.2M8.3 6.3a5 5 0 0 0 0 6.4M15.7 6.3a5 5 0 0 1 0 6.4M5.5 3.8a8.6 8.6 0 0 0 0 11.4M18.5 3.8a8.6 8.6 0 0 1 0 11.4',
  },
  eye: {
    d: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  },
  wave: { d: 'M4 10v4M8 6.5v11M12 9v6M16 4.5v15M20 10v4' },
  lock: { d: 'M6 10.5h12v10H6ZM8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7M12 14.5v2.5' },
  globe: {
    d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3.3 12h17.4M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9M12 3c-2.6 2.6-3.8 5.6-3.8 9s1.2 6.4 3.8 9',
  },
  camera: {
    d: 'M3 7.5h4.2L9 5h6l1.8 2.5H21V19H3ZM12 9.6a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2Z',
  },
  chat: { d: 'M4 4.5h16v11.5H8.5L4 20Z M7.5 8.5h9M7.5 12h6', fill: false },
  person: {
    d: 'M12 3.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4.5 20.5c.6-4 3.6-6.2 7.5-6.2s6.9 2.2 7.5 6.2Z',
    fill: true,
  },
  key: { d: 'M7.5 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM11 12h10M17.5 12v3M20.5 12v2.5' },
  trash: { d: 'M5 7h14M9.5 7V4.5h5V7M6.8 7l.9 13h8.6l.9-13' },
  refresh: { d: 'M19 12a7 7 0 1 1-2.1-5M19.5 4.5v4.2h-4.2' },
  message: { d: 'M5 5h14v10.5H9.5L5 19.5Z', fill: true },
} satisfies Record<string, Icon>;

export type IconName = keyof typeof ICONS;
