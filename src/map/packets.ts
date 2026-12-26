// The simulated mesh's packets on their way, drawn on a canvas over the map (MAP-99): each goes
// from its sender to one that repeats it, in the time it is on the air, and its way stays for a
// while. Frames are drawn only while something moves (MAP-60).
import type { Map as MapLibre } from 'maplibre-gl';
import type { Position } from '../domain/geo';
import { along } from './path';

/** Of the simulated mesh's message, its path and its region. */
export const MESSAGE_COLOUR = { light: '#0a6c62', dark: '#5eead4' };
type Theme = keyof typeof MESSAGE_COLOUR;
/** One of many has its own hue, with this saturation and lightness. */
const MANY = { light: '75%, 38%', dark: '80%, 70%' };
/** Seen on the light map and on the dark one. */
const COLLISION_COLOUR = '#e8500a';

/** Around the packet that is followed. */
const EDGE = { light: '#ffffff', dark: '#1b242c' };
/** Others are fainter than the one that is followed through them. */
const MANY_ALPHA = 0.7;

export interface Packet {
  from: Position;
  to: Position;
  start: number;
  ms: number;
  /** Of one of many messages; one alone has `MESSAGE_COLOUR`. */
  hue: number | null;
  /** How long its way fades after it, or `Infinity`, which stays as it is. */
  trailMs: number;
  /** The one that is followed: larger, and seen while it waits as well. */
  isFollowed?: boolean;
}

/** One of many sends, seen as a ring that spreads from it while it does. */
export interface Wave {
  at: Position;
  start: number;
  ms: number;
  hue: number;
}
/** How far it spreads, px. */
const WAVE = 26;

/** How long a collision is seen, swelling as it fades, ms. */
const COLLISION_MS = 900;

/** How much of its time is over, or null when all of it is. */
export const partOf = (start: number, ms: number, now: number): number | null =>
  now < start + ms ? Math.max((now - start) / ms, 0) : null;

/** When nothing of it is seen any more. */
const endOf = ({ start, ms, trailMs }: Packet): number => start + ms + trailMs;

export class Packets {
  readonly #map: MapLibre;
  readonly #canvas = document.createElement('canvas');
  #packets: Packet[] = [];
  #collisions: { at: Position; start: number }[] = [];
  /** The path that a direct message is to go. */
  #ahead: readonly Position[] = [];
  #waves: Wave[] = [];
  #frame = 0;
  #theme: Theme;

  constructor(map: MapLibre, theme: Theme) {
    this.#map = map;
    this.#theme = theme;
    this.#canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    map.getCanvasContainer().append(this.#canvas);
    // At once, or it would come after the map by a frame.
    map.on('move', this.#drawNow);
    map.on('resize', this.#wake);
  }

  setTheme(theme: Theme): void {
    this.#theme = theme;
    this.#wake();
  }

  readonly #drawNow = (): void => {
    cancelAnimationFrame(this.#frame);
    this.#draw();
  };

  readonly #wake = (): void => {
    this.#frame ||= requestAnimationFrame(this.#draw);
  };

  send(packet: Packet): void {
    // In a page that is away no frame clears them.
    this.#packets = this.#packets.filter((one) => endOf(one) > packet.start);
    this.#packets.push(packet);
    this.#wake();
  }

  spread(wave: Wave): void {
    this.#waves.push(wave);
    this.#wake();
  }

  /** Two came at once at one that hears both, which got neither. */
  collide(at: Position, start: number): void {
    this.#collisions = this.#collisions.filter((one) => one.start + COLLISION_MS > start);
    // Several at once at one place are one ring, or they would be a blot.
    if (this.#collisions.some((one) => one.at[0] === at[0] && one.at[1] === at[1])) return;
    this.#collisions.push({ at, start });
    this.#wake();
  }

  /** A new demo: what is on its way was another's. */
  start(ahead: readonly Position[]): void {
    this.#ahead = ahead;
    this.#packets = [];
    this.#collisions = [];
    this.#waves = [];
    this.#wake();
  }

  remove(): void {
    this.#map.off('move', this.#drawNow);
    this.#map.off('resize', this.#wake);
    cancelAnimationFrame(this.#frame);
    this.#canvas.remove();
  }

  readonly #draw = (): void => {
    const now = performance.now();
    const { clientWidth: width, clientHeight: height } = this.#map.getContainer();
    const context = this.#canvas.getContext('2d');
    if (!context) return;
    const [wide, high] = [width, height].map((px) => Math.round(px * devicePixelRatio));
    if (wide !== this.#canvas.width || high !== this.#canvas.height) {
      this.#canvas.width = wide ?? 0;
      this.#canvas.height = high ?? 0;
      this.#canvas.style.width = `${String(width)}px`;
      this.#canvas.style.height = `${String(height)}px`;
    }
    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.lineCap = 'round';
    this.#packets = this.#packets.filter((packet) => endOf(packet) > now);
    this.#waves = this.#waves.filter((wave) => {
      const part = partOf(wave.start, wave.ms, now);
      if (part !== null) this.#drawWave(context, wave, part);
      return part !== null;
    });
    const [followed, others] = [true, false].map((is) =>
      this.#packets.filter(({ isFollowed = false }) => isFollowed === is),
    );
    for (const packet of others ?? []) this.#drawPacket(context, packet, now);
    this.#drawAhead(context);
    for (const packet of followed ?? []) this.#drawPacket(context, packet, now);
    const last = followed?.at(-1);
    if (last) this.#drawFollowed(context, last, now);
    this.#collisions = this.#collisions.filter(({ at, start }) => {
      const part = partOf(start, COLLISION_MS, now);
      if (part !== null) this.#drawCollision(context, at, part);
      return part !== null;
    });
    const isMoving =
      this.#collisions.length > 0 ||
      this.#waves.length > 0 ||
      this.#packets.some(({ start, ms, trailMs }) => trailMs !== Infinity || start + ms > now);
    this.#frame = isMoving ? requestAnimationFrame(this.#draw) : 0;
  };

  /** It draws its way behind it. From one beside its repeater it is a dot. */
  #drawPacket(
    context: CanvasRenderingContext2D,
    { from, to, start, ms, hue, trailMs, isFollowed }: Packet,
    now: number,
  ): void {
    const part = partOf(start, ms, now);
    const a = this.#map.project(from);
    const b = this.#map.project(part === null ? to : along([from, to], part));
    const colour = this.#colourOf(hue);
    context.strokeStyle = colour;
    context.fillStyle = colour;
    context.globalAlpha =
      (part === null ? Math.max(1 - (now - start - ms) / trailMs, 0) : 1) *
      (hue === null ? 1 : MANY_ALPHA);
    context.lineWidth = a.x === b.x && a.y === b.y ? 8 : isFollowed ? 4 : 2;
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
    if (part === null || isFollowed) return;
    context.beginPath();
    context.arc(b.x, b.y, 3, 0, 2 * Math.PI);
    context.fill();
  }

  #drawWave(context: CanvasRenderingContext2D, { at, hue }: Wave, part: number): void {
    const { x, y } = this.#map.project(at);
    context.fillStyle = this.#colourOf(hue);
    context.strokeStyle = context.fillStyle;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(x, y, 5 + (WAVE - 5) * part, 0, 2 * Math.PI);
    context.globalAlpha = 0.22 * (1 - part);
    context.fill();
    context.globalAlpha = 0.8 * (1 - part);
    context.stroke();
    // Itself, for as long as it sends.
    context.globalAlpha = 1;
    context.beginPath();
    context.arc(x, y, 5, 0, 2 * Math.PI);
    context.fill();
  }

  #colourOf(hue: number | null): string {
    return hue === null ? MESSAGE_COLOUR[this.#theme] : `hsl(${String(hue)}, ${MANY[this.#theme]})`;
  }

  #drawAhead(context: CanvasRenderingContext2D): void {
    context.globalAlpha = 0.7;
    context.strokeStyle = MESSAGE_COLOUR[this.#theme];
    context.lineWidth = 2;
    context.setLineDash([1, 7]);
    context.beginPath();
    for (const place of this.#ahead) {
      const { x, y } = this.#map.project(place);
      context.lineTo(x, y);
    }
    context.stroke();
    context.setLineDash([]);
  }

  #drawFollowed(
    context: CanvasRenderingContext2D,
    { from, to, start, ms }: Packet,
    now: number,
  ): void {
    const { x, y } = this.#map.project(along([from, to], partOf(start, ms, now) ?? 1));
    context.globalAlpha = 1;
    context.fillStyle = MESSAGE_COLOUR[this.#theme];
    context.strokeStyle = EDGE[this.#theme];
    context.lineWidth = 3;
    context.beginPath();
    context.arc(x, y, 8, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
  }

  /** A ring, told apart without its colour too (MAP-12). */
  #drawCollision(context: CanvasRenderingContext2D, place: Position, part: number): void {
    const { x, y } = this.#map.project(place);
    context.strokeStyle = COLLISION_COLOUR;
    context.lineWidth = 1.5;
    context.globalAlpha = (1 - part) * 0.6;
    context.beginPath();
    context.arc(x, y, 4 + 4 * part, 0, 2 * Math.PI);
    context.stroke();
  }
}
