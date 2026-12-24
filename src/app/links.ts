// The companion's link from the browser: Web Bluetooth or Web Serial (MESH-10). Unproven on a radio.
import { UART, UsbFrames, wrapForUsb } from '../domain/companion';
import type { Link } from './companion';
import { hasSerial, openBytes } from './serial';

/** The part of Web Bluetooth that is used; TypeScript's DOM types do not have it. */
interface Characteristic extends EventTarget {
  value: DataView | null;
  startNotifications(): Promise<Characteristic>;
  writeValue(value: Uint8Array): Promise<void>;
}

interface Device extends EventTarget {
  gatt?: {
    connected: boolean;
    connect(): Promise<{
      getPrimaryService(uuid: string): Promise<{
        getCharacteristic(uuid: string): Promise<Characteristic>;
      }>;
    }>;
    disconnect(): void;
  };
}

interface Bluetooth {
  requestDevice(options: { filters: { services: string[] }[] }): Promise<Device>;
}

const bluetoothOf = (): Bluetooth | null =>
  (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth ?? null;

export type Transport = 'bluetooth' | 'usb';

/** What the browser offers (MESH-10). */
export const offers = (transport: Transport): boolean =>
  isSimulated() || (transport === 'usb' ? hasSerial() : bluetoothOf() !== null);

/** `npm run dev` with `?simulate`: the simulated companion and repeater, never in a build. */
const isSimulated = (): boolean =>
  import.meta.env.DEV && new URLSearchParams(location.search).has('simulate');

/** A link that is open, and how to close it without its closing being told as a loss (MESH-13). */
export interface Open {
  connection: Link;
  close: () => Promise<void>;
}

/**
 * The user's companion, by its own dialog: `none` was chosen, or it did not open. `chosen` is told
 * once the user has chosen it, from when connecting is timed (MESH-11).
 */
export function openLink(
  transport: Transport,
  chosen: () => void,
): Promise<Open | 'none' | 'failed'> {
  if (import.meta.env.DEV && isSimulated()) return openSimulated(chosen);
  return transport === 'usb' ? openUsb(chosen) : openBluetooth(chosen);
}

/**
 * To try the steps by hand: admin password `password`, guest `guest`; it stands in Bergen, one
 * repeater away, and has neighbours to tune from. It runs in real time, and `?simulate=20` loses 20 % of the packets in each direction
 * (10 by default, 0 for none).
 */
async function openSimulated(chosen: () => void): Promise<Open> {
  chosen();
  const [{ SimulatedCompanion }, { realClock }] = await Promise.all([
    import('../../test/companion'),
    import('./usb'),
  ]);
  const given = new URLSearchParams(location.search).get('simulate');
  const percent = given ? Number(given) : 10;
  const companion = new SimulatedCompanion(realClock, {
    name: 'Simulated companion',
    // In the city, reaching Fløyen through the repeater on Ulriken.
    companionAt: { lat: 60.3913, lon: 5.3221 },
    path: [0x3c],
    foundPath: [0x3c],
    others: [
      { key: `3c${'a7'.repeat(31)}`, name: 'NO-5003 Ulriken', at: { lat: 60.3779, lon: 5.3868 } },
    ],
    // Two heard lately, one too weak, one too old; two more answer `discover.neighbors`.
    neighbours: [
      { key: '3ca7a7a7a7a7a7a7', heardAgo: 3 * 3600, snr: 7.5 },
      { key: 'a4e0915bc3d27f02', heardAgo: 20 * 3600, snr: 2.25 },
      { key: '7b2d40e1f9a6c533', heardAgo: 3600, snr: -4 },
      { key: 'e91c06d3a2b84f44', heardAgo: 6 * 24 * 3600, snr: 5 },
    ],
    discovers: [
      { key: '5d8a2f17c0e9b355', heardAgo: 0, snr: 4.5 },
      { key: 'c06b93e4a71d2f66', heardAgo: 0, snr: 1.75 },
    ],
    air: { loss: Number.isFinite(percent) ? percent / 100 : 0.1, random: Math.random },
  });
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  // Set up once for Bergen, and once for Oslo, which the plan would remove (MAP-37).
  for (const line of ['no', 'no-46 no', 'no-4601 no-46', 'no-03 no'])
    companion.repeater.table.command(`region put ${line}`);
  return { connection: companion.link, close: () => Promise.resolve() };
}

async function openUsb(chosen: () => void): Promise<Open | 'none' | 'failed'> {
  const bytes = await openBytes(chosen);
  if (typeof bytes === 'string') return bytes;
  const frames = new UsbFrames();
  return {
    connection: {
      write: (frame) => bytes.write(wrapForUsb(frame)),
      listen: (heard) => {
        bytes.listen((piece) => {
          if (piece === null) heard(null);
          else for (const frame of frames.read(piece)) heard(frame);
        });
      },
    },
    close: bytes.close,
  };
}

/** One frame a write or a notification, on the UART service (`esp32/SerialBLEInterface.cpp`). */
async function openBluetooth(chosen: () => void): Promise<Open | 'none' | 'failed'> {
  const bluetooth = bluetoothOf();
  if (!bluetooth) return 'failed';
  let device: Device;
  try {
    device = await bluetooth.requestDevice({ filters: [{ services: [UART.service] }] });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return 'none';
    return 'failed';
  }
  chosen();
  const { gatt } = device;
  if (!gatt) return 'failed';
  let toCompanion: Characteristic;
  let fromCompanion: Characteristic;
  try {
    const service = await (await gatt.connect()).getPrimaryService(UART.service);
    toCompanion = await service.getCharacteristic(UART.toCompanion);
    fromCompanion = await service.getCharacteristic(UART.fromCompanion);
    await fromCompanion.startNotifications();
  } catch {
    gatt.disconnect();
    return 'failed';
  }
  const ears: { heard: ((frame: Uint8Array | null) => void) | null; isClosing: boolean } = {
    heard: null,
    isClosing: false,
  };
  fromCompanion.addEventListener('characteristicvaluechanged', () => {
    const { value } = fromCompanion;
    if (value)
      ears.heard?.(
        new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)),
      );
  });
  // Over Bluetooth the loss is told only once closing has ended (MESH-13, H).
  device.addEventListener('gattserverdisconnected', () => {
    if (!ears.isClosing) ears.heard?.(null);
  });
  // A write while one is in flight is refused by the browser, so they go one after another.
  let writing: Promise<unknown> = Promise.resolve();
  return {
    connection: {
      write: (frame) => {
        const write = writing.then(() => toCompanion.writeValue(frame));
        writing = write.catch(() => undefined);
        return write;
      },
      listen: (heard) => {
        ears.heard = heard;
      },
    },
    close: () => {
      ears.isClosing = true;
      gatt.disconnect();
      return Promise.resolve();
    },
  };
}
