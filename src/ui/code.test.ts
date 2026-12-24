import { describe, expect, it } from 'vitest';
import { codeOf, MARGIN } from './code';

const link =
  'meshcore://channel/add?name=%23bergen&secret=1ca824b46cd39bf4059f2fdf2f2b51fd&region_scope=no-bergen';

describe('the code to scan', () => {
  const { size, path } = codeOf(link);
  const runs = [...path.matchAll(/M(\d+) (\d+)h(\d+)/g)].map(([, x, y, run]) => [
    Number(x),
    Number(y),
    Number(run),
  ]);

  it('has a light margin of four modules (CHAN-45)', () => {
    expect(MARGIN).toBe(4);
    for (const [x = 0, y = 0, run = 0] of runs) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(MARGIN);
      expect(Math.max(x + run, y + 1)).toBeLessThanOrEqual(size - MARGIN);
    }
  });

  it('has the three finder patterns in their corners', () => {
    const end = size - MARGIN - 7;
    expect(runs).toContainEqual([MARGIN, MARGIN, 7]);
    expect(runs).toContainEqual([end, MARGIN, 7]);
    expect(runs).toContainEqual([MARGIN, end, 7]);
  });

  it('grows with what it holds', () => {
    expect(codeOf('a').size).toBeLessThan(size);
  });
});
