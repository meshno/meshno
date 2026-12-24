import { describe, expect, it } from 'vitest';
import { PacketMotion } from './motion';

describe('a packet’s motion (MAP-54, MAP-91)', () => {
  it('goes out to the repeater, waits there, and comes back from it', () => {
    const motion = new PacketMotion();
    motion.out(0, 1000);
    expect(motion.at(0)?.s).toBe(0);
    expect(motion.at(1000)?.s).toBe(1);
    expect(motion.at(5000)).toMatchObject({ s: 1, isWaiting: true });
    motion.back(5000);
    // No jump: it starts back from the repeater.
    expect(motion.at(5000)?.s).toBe(1);
    expect(motion.at(5300)?.s).toBeLessThan(1);
    expect(motion.at(9000)).toBeNull();
  });

  it('the next sending waits for the answer to come back, as it would be shown otherwise', () => {
    const motion = new PacketMotion();
    motion.out(0, 1000);
    motion.back(2000);
    // The next command goes 85 ms after the answer: its packet starts when the answer is home.
    motion.out(2085, 1000);
    expect(motion.at(2100)?.s).toBeGreaterThan(0.5);
    const home = motion.backEnds();
    expect(home).toBeGreaterThan(2085);
    expect(motion.at(home + 1)?.s).toBeLessThan(0.05);
    expect(motion.at(home + 1000)?.s).toBe(1);
  });

  it('an answer before it arrived turns it at the repeater, not before', () => {
    const motion = new PacketMotion();
    motion.out(0, 2000);
    const midway = motion.at(600)?.s ?? 0;
    motion.back(600);
    expect(motion.at(1200)?.s).toBeGreaterThan(midway);
    expect(motion.at(2000)).toMatchObject({ s: 1, isWaiting: false });
    expect(motion.at(2300)?.s).toBeLessThan(1);
    // The next sending, sent meanwhile, starts when that answer is home.
    motion.out(2100, 1000);
    expect(motion.at(2400)?.s).toBeLessThan(1);
    expect(motion.at(3400 + 1)?.s).toBeLessThan(0.05);
    expect(motion.at(4400)?.s).toBe(1);
  });

  it('unanswered, it fades where it waits; nothing is queued after', () => {
    const motion = new PacketMotion();
    motion.out(0, 1000);
    motion.stop(3000);
    expect(motion.at(3000)).toMatchObject({ s: 1, opacity: 1 });
    expect(motion.at(3700)?.opacity).toBeLessThan(1);
    expect(motion.at(10_000)).toBeNull();
  });

  it('needs frames while it moves or waits, none when it is gone (MAP-60)', () => {
    const motion = new PacketMotion();
    expect(motion.isBusy(0)).toBe(false);
    motion.out(0, 1000);
    expect(motion.isBusy(500)).toBe(true);
    expect(motion.isBusy(4000)).toBe(true);
    motion.back(4000);
    expect(motion.isBusy(9000)).toBe(false);
  });
});
