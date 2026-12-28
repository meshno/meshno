// What the site knows of firmware releases (chapter 14).

/** Major, minor and patch of a MeshCore release. */
export type Release = readonly [number, number, number];

/** The newest MeshCore release known (USB-18). */
export const NEWEST: Release = [1, 19, 0];

/** EasySkyMesh's first two numbers, and the MeshCore release each is built on (FW-06). */
const EASY_SKY_MESH: [number, number, Release][] = [
  [15, 0, [1, 15, 0]],
  [16, 0, [1, 16, 0]],
  [16, 1, [1, 16, 0]],
  [17, 0, [1, 16, 0]],
  [17, 1, [1, 17, 1]],
  [18, 0, [1, 18, 0]],
  [19, 0, [1, 19, 0]],
];

export interface Version {
  /** As the repeater names it: `v1.18.0` or `PowerSaving17.1.6`. */
  shown: string;
  isEasySkyMesh: boolean;
  /** The MeshCore release it is taken as; `old` is before any known, `unknown` is not known. */
  release: Release | 'old' | 'unknown';
}

/** The answer to `ver`, or null where it is not a version (USB-15, USB-18, USB-19, FW-06, FW-07). */
export function readVersion(reply: string): Version | null {
  const text = reply.trim();
  const meshCore = /^v(\d+)\.(\d+)\.(\d+)(?=[ -]|$)/.exec(text);
  if (meshCore) {
    const release: Release = [Number(meshCore[1]), Number(meshCore[2]), Number(meshCore[3])];
    return {
      shown: meshCore[0],
      isEasySkyMesh: false,
      release: isAtLeast(release, NEWEST) ? NEWEST : release,
    };
  }
  const easy = /^PowerSaving(\d+)(?:\.(\d+))?(?:\.\d+)?(?= |$)/.exec(text);
  if (!easy) return null;
  const numbers: Release = [Number(easy[1]), Number(easy[2] ?? 0), 0];
  const row = EASY_SKY_MESH.find(([major, minor]) => major === numbers[0] && minor === numbers[1]);
  const release =
    row?.[2] ??
    (!isAtLeast(numbers, [15, 0, 0]) ? 'old' : isAtLeast(numbers, [19, 0, 0]) ? NEWEST : 'unknown');
  return { shown: easy[0], isEasySkyMesh: true, release };
}

/** Whether a release is this one or later. */
export function isAtLeast(release: Release, than: Release): boolean {
  for (const at of [0, 1, 2] as const) {
    if (release[at] !== than[at]) return release[at] > than[at];
  }
  return true;
}

/**
 * What the copied commands can be made for, newest first (CMD-09). A release that needs other
 * commands is a line here, and the one before it gets its `to`.
 */
export const COPY_FOR: readonly { from: Release; to: Release | null }[] = [
  { from: [1, 19, 0], to: null },
  { from: [1, 16, 0], to: [1, 18, 0] },
];

/** `set advert.loc` came in 1.19 (SET-58). */
export const hasAdvertLoc = (release: Version['release']): boolean =>
  typeof release !== 'string' && isAtLeast(release, [1, 19, 0]);
