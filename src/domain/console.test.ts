import { describe, expect, it } from 'vitest';
import { askedAbout, isUnanswered, meaningOf, refusalOf } from './console';

describe('the console (MESH-142 to MESH-144)', () => {
  it('refuses a line too long, with a control character, or that works only over USB', () => {
    expect(refusalOf('a'.repeat(160))).toBeNull();
    expect(refusalOf('ø'.repeat(81))).toBe('long');
    expect(refusalOf('get name\u0007')).toBe('control');
    for (const line of ['erase', 'log', 'stats-core', 'set freq 869.5', 'get prv.key', 'get acl']) {
      expect(refusalOf(line)).toBe('usb');
    }
    expect(refusalOf('log start')).toBeNull();
    expect(refusalOf('get radio')).toBeNull();
  });

  it('asks first about what can cut it off or harm it', () => {
    expect(askedAbout('set radio 869.618,62.5,8,8')).toBe('radio');
    expect(askedAbout('set tx 22')).toBe('tx');
    expect(askedAbout('set repeat off')).toBe('repeat');
    expect(askedAbout('set repeat on')).toBeNull();
    expect(askedAbout('password hemmelig')).toBe('password');
    expect(askedAbout('poweroff')).toBe('off');
    expect(askedAbout('get tx')).toBeNull();
    // As the firmware matches them, by how they start.
    expect(askedAbout('reboot now')).toBe('reboot');
    expect(askedAbout('shutdownx')).toBe('off');
  });

  it('does not wait for what never answers', () => {
    expect(isUnanswered('reboot')).toBe(true);
    expect(isUnanswered('clkreboot')).toBe(true);
    expect(isUnanswered('ver')).toBe(false);
    expect(isUnanswered('reboot now')).toBe(true);
    expect(isUnanswered('poweroffx')).toBe(true);
  });
});

describe('what a known reply says (UI-80)', () => {
  it('words a radio, and a table with only the wildcard', () => {
    expect(meaningOf('get radio', '> 869.6179809,62.500,8,8')).toEqual({
      kind: 'radio',
      mhz: '869.618',
      khz: '62.5',
      sf: '8',
      cr: '8',
    });
    expect(meaningOf('region', '*^ F')).toEqual({ kind: 'noRegions' });
  });

  it('says nothing of what it does not know', () => {
    expect(meaningOf('get radio', 'Error')).toBeNull();
    expect(meaningOf('region', '*\n  no ^F')).toBeNull();
    expect(meaningOf('ver', 'v1.18.0')).toBeNull();
  });
});
