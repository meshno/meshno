import { describe, expect, it } from 'vitest';
import { judge } from './replies';

describe('a reply is judged (USB-32)', () => {
  it('done', () => {
    expect(judge('set radio 869.618,62.5,8,8', 'OK - reboot to apply')).toBe('done');
    expect(judge('region put Bergen', 'OK - (flood allowed)')).toBe('done');
    expect(judge('set repeat on', 'OK - repeat is now ON')).toBe('done');
    expect(judge('set lat 60.39750', 'ok')).toBe('done');
    expect(judge('powersaving', 'off')).toBe('done');
    expect(judge('powersaving', 'on')).toBe('done');
    expect(judge('powersaving off', 'off')).toBe('done');
    expect(judge('powersaving on', 'on - After 2 minutes')).toBe('done');
    expect(judge('region default no', ' default scope is now no')).toBe('done');
    expect(judge('password secret', 'password now: secret')).toBe('done');
    expect(judge('region def no vestland', '*\n no F\n  vestland F\n')).toBe('done');
    expect(judge('time 1795000000', 'OK - clock set: 10:00 - 26/11/2026 UTC')).toBe('done');
  });

  it('done, though the clock was set or is ahead', () => {
    expect(judge('time 1795000000', '(ERR: clock cannot go backwards)')).toBe('done');
    expect(judge('clock sync', 'ERR: clock cannot go backwards')).toBe('done');
    expect(judge('clock sync', 'something')).toBe('noted');
    expect(judge('clock sync', 'OK - clock set: 10:00 - 26/11/2026 UTC')).toBe('done');
  });

  it('done: a region removed by the first of two (USB-14)', () => {
    expect(judge('region remove Bergen', 'Err - not found', true)).toBe('done');
    expect(judge('region remove Bergen', 'Err - not found')).toBe('refused');
  });

  it('noted: not on this board', () => {
    expect(judge('gps on', 'gps toggle not found')).toBe('noted');
    expect(judge('gps advert prefs', 'Unknown command')).toBe('noted');
    expect(judge('set radio.rxgain on', 'Error: unsupported')).toBe('noted');
    expect(judge('set radio.fem.rxgain off', 'unknown config: radio.fem.rxgain off')).toBe('noted');
  });

  it('refused, in any case of letters', () => {
    expect(judge('set radio 1,2,3,4', 'Error, invalid radio params')).toBe('refused');
    expect(judge('region remove no', 'Err - not empty')).toBe('refused');
    expect(judge('set foo 1', 'unknown config: foo 1')).toBe('refused');
    expect(judge('foo', 'Unknown command')).toBe('refused');
    expect(judge('set dutycycle 200', 'ERROR: dutycycle must be 1-100')).toBe('refused');
    expect(judge('time 1', 'ERR: clock cannot go backwards')).toBe('refused');
  });

  it('unexpected: anything else', () => {
    expect(judge('powersaving on', 'Board not supported')).toBe('unexpected');
    expect(judge('powersaving', 'maybe')).toBe('unexpected');
    expect(judge('region def no', 'no F')).toBe('unexpected');
    expect(judge('set name x', '')).toBe('unexpected');
  });

  it('after spaces at both ends are removed', () => {
    expect(judge('set tx 10', '  OK  ')).toBe('done');
    expect(judge('set tx 10', ' Err - bad')).toBe('refused');
  });
});
