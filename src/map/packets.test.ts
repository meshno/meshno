import { expect, it } from 'vitest';
import { partOf } from './packets';

it('goes its way in the time on the air, and is gone when it is there', () => {
  expect(partOf(1000, 600, 990)).toBe(0);
  expect(partOf(1000, 600, 1300)).toBe(0.5);
  expect(partOf(1000, 600, 1600)).toBeNull();
});
