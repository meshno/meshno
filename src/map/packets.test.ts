import { expect, it } from 'vitest';
import { stateOf } from './packets';

it('goes its way in the time on the air, and is gone when it is there', () => {
  const packet = { start: 1000, ms: 600 };
  expect(stateOf(packet, 1000)).toEqual({ part: 0, faded: 0 });
  expect(stateOf(packet, 1300)).toEqual({ part: 0.5, faded: 0 });
  expect(stateOf(packet, 1600)).toBeNull();
});

it('stops and fades where it is lost', () => {
  const packet = { start: 1000, ms: 600, lostAt: 1300 };
  expect(stateOf(packet, 1300)).toEqual({ part: 0.5, faded: 0 });
  expect(stateOf(packet, 1550)).toEqual({ part: 0.5, faded: 0.5 });
  expect(stateOf(packet, 1800)).toBeNull();
});
