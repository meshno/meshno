// The simulated mesh's packets on their way, drawn on a canvas over the map (MAP-99): each goes
// from its sender to one that can hear it in the time it is on the air. Frames are drawn only
// while there is one (MAP-60).
import type { Map as MapLibre } from 'maplibre-gl';
import type { Position } from '../domain/geo';
import { along } from './path';

/** One for each message, taken in turn; told apart in both themes. */
export const MESSAGE_COLOURS = {
  light: [
    '#0a6c62',
    '#b4235a',
    '#4a3fc4',
    '#a34a00',
    '#1766c2',
    '#5f6f00',
    '#8e24aa',
    '#d0342c',
    '#0b86a3',
    '#2f8a34',
  ],
  dark: [
    '#5eead4',
    '#ff7eb0',
    '#a9a2ff',
    '#ffb454',
    '#6db7ff',
    '#d3e34a',
    '#e59bff',
    '#ff8a70',
    '#2fd3f7',
    '#7ee081',
  ],
};

export interface Packet {
  /** Which it is, to be told that it was lost. */
  key: string;
  from: Position;
  to: Position;
  start: number;
  ms: number;
  /** Its place in the colours. */
  colour: number;
  lostAt?: number;
}

/** One that is lost stops and fades, swelling, ms. */
const LOST_MS = 500;
/** How much of its way its tail is. */
const TAIL = 0.3;

/** How far on its way it is, and how much of its fading is over; null when it is gone. */
export function stateOf(
  { start, ms, lostAt }: Pick<Packet, 'start' | 'ms' | 'lostAt'>,
  now: number,
): { part: number; faded: number } | null {
  const partAt = (at: number): number => Math.min(Math.max((at - start) / ms, 0), 1);
  if (lostAt === undefined) return now < start + ms ? { part: partAt(now), faded: 0 } : null;
  const faded = (now - lostAt) / LOST_MS;
  return faded < 1 ? { part: partAt(lostAt), faded: Math.max(faded, 0) } : null;
}

export class Packets {
  readonly #map: MapLibre;
  readonly #canvas = document.createElement('canvas');
  #packets: Packet[] = [];
  #frame = 0;
  #colours: readonly string[];

  constructor(map: MapLibre, colours: readonly string[]) {
    this.#map = map;
    this.#colours = colours;
    this.#canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    map.getCanvasContainer().append(this.#canvas);
  }

  setColours(colours: readonly string[]): void {
    this.#colours = colours;
  }

  /** Steps back while a message's path is shown. */
  dim(isDim: boolean): void {
    this.#canvas.style.opacity = isDim ? '0.2' : '';
  }

  send(packet: Packet): void {
    // In a page that is away no frame clears them.
    this.#packets = this.#packets.filter((one) => stateOf(one, packet.start) !== null);
    this.#packets.push(packet);
    this.#frame ||= requestAnimationFrame(this.#draw);
  }

  lose(key: string, now: number): void {
    const packet = this.#packets.findLast((one) => one.key === key && one.lostAt === undefined);
    if (packet) packet.lostAt = now;
  }

  remove(): void {
    cancelAnimationFrame(this.#frame);
    this.#canvas.remove();
  }

  readonly #draw = (): void => {
    const now = performance.now();
    const { clientWidth: width, clientHeight: height } = this.#map.getContainer();
    const context = this.#canvas.getContext('2d');
    if (!context) return;
    // Its size, set anew, also clears it.
    this.#canvas.width = width * devicePixelRatio;
    this.#canvas.height = height * devicePixelRatio;
    this.#canvas.style.width = `${String(width)}px`;
    this.#canvas.style.height = `${String(height)}px`;
    context.scale(devicePixelRatio, devicePixelRatio);
    context.lineCap = 'round';
    this.#packets = this.#packets.filter((packet) => {
      const state = stateOf(packet, now);
      if (state) this.#drawOne(context, packet, state);
      return state;
    });
    this.#frame = this.#packets.length > 0 ? requestAnimationFrame(this.#draw) : 0;
  };

  #drawOne(
    context: CanvasRenderingContext2D,
    { from, to, lostAt, colour }: Packet,
    { part, faded }: { part: number; faded: number },
  ): void {
    const at = this.#map.project(along([from, to], part));
    const tail = this.#map.project(along([from, to], Math.max(part - TAIL, 0)));
    context.strokeStyle = this.#colours[colour] ?? '';
    context.fillStyle = context.strokeStyle;
    context.lineWidth = 2;
    context.globalAlpha = 0.45 * (1 - faded);
    context.beginPath();
    context.moveTo(tail.x, tail.y);
    context.lineTo(at.x, at.y);
    context.stroke();
    context.globalAlpha = 1 - faded;
    context.beginPath();
    context.arc(at.x, at.y, 3 + 5 * faded, 0, 2 * Math.PI);
    // A lost one is a ring (MAP-12).
    if (lostAt === undefined) context.fill();
    else context.stroke();
  }
}
