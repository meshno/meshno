// What the console sends as the user types it, and what it refuses or asks about first (chapter 07,
// "Console").
import { bytesOf, hasControl } from './settings';

/** A line typed goes without a tag (MESH-140), so it has all of the 160 bytes (`BaseChatMesh.h:8`). */
export const TYPED_BYTES = 160;

export type ConsoleRefusal = 'long' | 'control' | 'usb';

/** What works only over USB (`CommonCLI.cpp:280,472-479,607,711`, `repeater:1264`). */
const USB_ONLY = [
  /^erase( |$)/,
  /^log$/,
  /^stats-/,
  /^set freq( |$)/,
  /^get prv\.key( |$)/,
  /^get acl( |$)/,
];

/** MESH-142. */
export function refusalOf(line: string): ConsoleRefusal | null {
  if (bytesOf(line) > TYPED_BYTES) return 'long';
  if (hasControl(line)) return 'control';
  if (USB_ONLY.some((pattern) => pattern.test(line.trim()))) return 'usb';
  return null;
}

export type Asked =
  | 'radio'
  | 'tempradio'
  | 'off'
  | 'repeat'
  | 'reboot'
  | 'clkreboot'
  | 'ota'
  | 'key'
  | 'password'
  | 'tx';

/**
 * MESH-143: what is asked about first, by what it does. The firmware knows these by how they start,
 * so `reboot now` restarts it too (`CommonCLI.cpp:194-267`).
 */
export function askedAbout(line: string): Asked | null {
  const text = line.trim();
  const found: [RegExp, Asked][] = [
    [/^set radio( |$)/, 'radio'],
    [/^tempradio( |$)/, 'tempradio'],
    [/^(poweroff|shutdown)/, 'off'],
    [/^set repeat off$/, 'repeat'],
    [/^reboot/, 'reboot'],
    [/^clkreboot/, 'clkreboot'],
    [/^start ota/, 'ota'],
    [/^set prv\.key( |$)/, 'key'],
    [/^password( |$)/, 'password'],
    [/^set tx( |$)/, 'tx'],
  ];
  return found.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

/** MESH-144: these never answer, known by how they start (`CommonCLI.cpp:194-201`). */
export const isUnanswered = (line: string): boolean =>
  /^(reboot|clkreboot|poweroff|shutdown)/.test(line);

/**
 * What a known reply says, as `radio` or `no regions` for the text to word (UI-80): `get radio` as
 * `frequency,bandwidth,spreading factor,coding rate`, and `region` with only the wildcard, which
 * floods are allowed (`RegionMap.cpp:288-297`).
 */
export type Meaning =
  { kind: 'radio'; mhz: string; khz: string; sf: string; cr: string } | { kind: 'noRegions' };

export function meaningOf(command: string, reply: string): Meaning | null {
  const text = reply.trim();
  if (command === 'get radio') {
    const [mhz = '', khz = '', sf = '', cr = ''] = text.replace(/^> /, '').split(',');
    return [mhz, khz, sf, cr].every((part) => /^\d+(\.\d+)?$/.test(part))
      ? {
          kind: 'radio',
          mhz: String(Number(Number(mhz).toFixed(3))),
          khz: String(Number(khz)),
          sf: String(Number(sf)),
          cr: String(Number(cr)),
        }
      : null;
  }
  return command === 'region' && /^\*\^? F$/.test(text) ? { kind: 'noRegions' } : null;
}
