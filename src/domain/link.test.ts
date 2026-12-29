import { describe, expect, it } from 'vitest';
import { readLink, writeLink, type Link } from './link';

const BERGEN = { lat: 60.3975, lon: 5.3245 };
const empty: Link = {
  task: 'repeater',
  step: null,
  at: null,
  name: null,
  changed: {},
  regions: [],
  limits: {},
  channelRegions: true,
};
const AT = '&at=60.39750_5.32450';

describe('writing a link (chapter 05)', () => {
  it('writes the chapter’s example', () => {
    const link: Link = {
      ...empty,
      at: BERGEN,
      name: 'Skuteviken',
      changed: { floodMax: 32 },
      limits: { levels: { no: { kommune: 10 } } },
    };
    expect(writeLink(link)).toBe(
      'link=1&task=repeater&name=Skuteviken&floodMax=32&limit.no.kommune=10&at=60.39750_5.32450',
    );
    expect(readLink(writeLink(link))).toEqual(link);
  });

  it('holds only the task without a place, and for an update (LINK-13, LINK-14)', () => {
    expect(writeLink({ ...empty, changed: { floodMax: 32 } })).toBe('link=1&task=repeater');
    expect(writeLink({ ...empty, task: 'update', at: BERGEN, name: 'x' })).toBe(
      'link=1&task=update',
    );
  });

  it('writes no password, and nothing that is not valid (LINK-13, LINK-25)', () => {
    const text = writeLink({
      ...empty,
      at: BERGEN,
      name: 'a:b',
      changed: { guestPassword: 'secret', txPower: 99, femRxGain: null, floodAdvertHours: 'key' },
      regions: ['ok', 'not ok'],
    });
    expect(text).toBe(
      'link=1&task=repeater&femRxGain=none&floodAdvertHours=key&regions=ok&at=60.39750_5.32450',
    );
  });

  it('encodes as UTF-8, a space as %20 and a plus as itself (LINK-21)', () => {
    const link: Link = { ...empty, at: BERGEN, name: 'Ålesund + nord', regions: ['Øst', 'b'] };
    const text = writeLink(link);
    expect(text).toContain('name=%C3%85lesund%20%2B%20nord');
    expect(text).toContain('regions=%C3%98st.b');
    expect(readLink(text)).toEqual(link);
  });

  it('has nothing at which an app ends a link in a text, and reads the commas of before (LINK-21, LINK-22)', () => {
    const link: Link = { ...empty, at: BERGEN, name: "Nes (nord)'!", regions: ['a', 'b'] };
    const text = writeLink(link);
    expect(text).not.toMatch(/[,!'()*]/);
    expect(readLink(text)).toEqual(link);
    expect(readLink('link=1&task=repeater&regions=a,b&at=60.39750,5.32450')).toEqual({
      ...link,
      name: null,
    });
  });

  it('holds a repeater’s step, with its place alone (UI-25)', () => {
    const link: Link = { ...empty, step: 'send', at: BERGEN };
    expect(writeLink(link)).toBe(`link=1&task=repeater&step=send${AT}`);
    expect(readLink(writeLink(link))).toEqual(link);
    expect(writeLink({ ...link, task: 'companion' })).toBe(`link=1&task=companion${AT}`);
    for (const text of [`&step=place${AT}`, '&step=send'])
      expect(readLink(`link=1&task=repeater${text}`)).toHaveProperty('kind', 'wrong');
    expect(readLink(`link=1&task=companion&step=send${AT}`)).toHaveProperty('kind', 'wrong');
  });

  it('keeps a companion’s keys to its own', () => {
    const link: Link = {
      ...empty,
      task: 'companion',
      at: BERGEN,
      name: 'x',
      changed: { floodMax: 32 },
      limits: { border: 0 },
      channelRegions: false,
    };
    expect(writeLink(link)).toBe(
      'link=1&task=companion&limit.border=0&channelRegions=out&at=60.39750_5.32450',
    );
  });
});

describe('reading a link (LINK-01 to LINK-04, LINK-20 to LINK-24)', () => {
  const wrong = (key: string | null): unknown => ({ kind: 'wrong', key });

  it('reads one without a place, and an empty name as none typed yet', () => {
    expect(readLink('link=1&task=companion')).toMatchObject({ task: 'companion', at: null });
    expect(readLink(`link=1&task=repeater&name=${AT}`)).toMatchObject({ name: '' });
    expect(readLink(`link=1&task=repeater${AT}`)).toMatchObject({ name: null });
  });

  it('takes `+` as a plus, and decodes once', () => {
    expect(readLink(`link=1&task=repeater&name=a+b%2541${AT}`)).toMatchObject({
      name: 'a+b%41',
    });
  });

  it('refuses a newer version as such, and another as wrong (LINK-24)', () => {
    expect(readLink('link=2&task=repeater')).toEqual({ kind: 'newer' });
    expect(readLink('link=0&task=repeater')).toEqual(wrong('link'));
    expect(readLink('link=x&task=repeater')).toEqual(wrong('link'));
    expect(readLink('task=repeater&link=1')).toEqual(wrong(null));
  });

  it('refuses control characters however written (LINK-02)', () => {
    for (const code of ['%0D', '%0A', '%00', '%7F']) {
      expect(readLink(`link=1&task=repeater&name=a${code}b${AT}`)).toEqual(wrong('name'));
    }
  });

  it('refuses what cannot be decoded (LINK-04)', () => {
    expect(readLink(`link=1&task=repeater&name=%E2%28${AT}`)).toEqual(wrong('name'));
    expect(readLink(`link=1&task=repeater&name=%${AT}`)).toEqual(wrong('name'));
  });

  it('needs the task, and `at` last, without which nothing else stands (LINK-20, LINK-22)', () => {
    expect(readLink('link=1')).toEqual(wrong('task'));
    expect(readLink('link=1&task=boat')).toEqual(wrong('task'));
    expect(readLink('link=1&task=repeater&floodMax=32')).toEqual(wrong('at'));
    expect(readLink(`link=1&task=repeater${AT}&floodMax=32`)).toEqual(wrong('at'));
    expect(readLink(`link=1${AT}&task=repeater`)).toEqual(wrong('at'));
    expect(readLink(`link=1&floodMax=32&task=repeater${AT}`)).toMatchObject({
      changed: { floodMax: 32 },
    });
  });

  it('fails a link cut anywhere after the task (LINK-22)', () => {
    const whole = `link=1&task=repeater&name=Skuteviken&floodMax=32${AT}`;
    const start = whole.indexOf('&', 'link=1&task=repeater'.length - 1);
    for (let end = start + 1; end < whole.length; end++) {
      expect(readLink(whole.slice(0, end))).toHaveProperty('kind', 'wrong');
    }
    expect(readLink(whole)).not.toHaveProperty('kind');
  });

  it('wants five decimals and a place on earth in `at`', () => {
    expect(readLink('link=1&task=repeater&at=60.3975,5.32450')).toEqual(wrong('at'));
    expect(readLink('link=1&task=repeater&at=91.00000,5.32450')).toEqual(wrong('at'));
    expect(readLink('link=1&task=repeater&at=-33.86880,151.20930')).toMatchObject({
      at: { lat: -33.8688, lon: 151.2093 },
    });
  });

  it('refuses a key unknown, twice, of the other task, or empty, and a link too long (LINK-23)', () => {
    expect(readLink(`link=1&task=repeater&colour=red${AT}`)).toEqual(wrong(null));
    expect(readLink(`link=1&task=repeater&floodMax=3&floodMax=3${AT}`)).toEqual(wrong('floodMax'));
    expect(readLink('link=1&task=repeater&task=repeater')).toEqual(wrong('task'));
    expect(readLink(`link=1&task=companion&floodMax=3${AT}`)).toEqual(wrong('floodMax'));
    expect(readLink(`link=1&task=repeater&channelRegions=out${AT}`)).toEqual(
      wrong('channelRegions'),
    );
    expect(readLink(`link=1&task=update${AT}`)).toEqual(wrong('at'));
    expect(readLink(`link=1&task=repeater&floodMax=${AT}`)).toEqual(wrong('floodMax'));
    expect(readLink(`link=1&task=repeater&floodMax${AT}`)).toEqual(wrong('floodMax'));
    const long = `link=1&task=repeater&name=${'a'.repeat(8000)}${AT}`;
    expect(readLink(long)).toEqual(wrong(null));
  });

  it('checks each setting as chapter 04 does (LINK-01)', () => {
    const read = (field: string): unknown => readLink(`link=1&task=repeater&${field}${AT}`);
    expect(read('txPower=22')).toMatchObject({ changed: { txPower: 22 } });
    expect(read('txPower=23')).toEqual(wrong('txPower'));
    expect(read('txPower=2e1')).toEqual(wrong('txPower'));
    expect(read('txPower=none')).toEqual(wrong('txPower'));
    expect(read('agcResetInterval=none')).toMatchObject({ changed: { agcResetInterval: null } });
    expect(read('femRxGain=off')).toMatchObject({ changed: { femRxGain: 'off' } });
    expect(read('loopDetect=strict')).toMatchObject({ changed: { loopDetect: 'strict' } });
    expect(read('loopDetect=1')).toEqual(wrong('loopDetect'));
    expect(read('floodAdvertHours=key')).toMatchObject({ changed: { floodAdvertHours: 'key' } });
    expect(read('floodAdvertHours=72')).toMatchObject({ changed: { floodAdvertHours: 72 } });
    expect(read('defaultRegion=kommune')).toMatchObject({ changed: { defaultRegion: 'kommune' } });
    expect(read('defaultRegion=no-46')).toEqual(wrong('defaultRegion'));
    expect(read('sharePosition=gps')).toMatchObject({ changed: { sharePosition: 'gps' } });
    expect(read('guestPassword=x')).toEqual(wrong(null));
  });

  it('checks the name, regions, limits and channels’ regions', () => {
    const read = (field: string, task = 'repeater'): unknown =>
      readLink(`link=1&task=${task}&${field}${AT}`);
    expect(read('name=a%2Cb')).toEqual(wrong('name'));
    expect(read(`name=${'Å'.repeat(40)}`)).toMatchObject({ name: 'Å'.repeat(40) });
    expect(read('regions=ab,c_d,%C3%A6')).toMatchObject({ regions: ['ab', 'c_d', 'æ'] });
    expect(read('regions=ab,ab')).toEqual(wrong('regions'));
    expect(read('regions=a%2Cb')).toEqual(wrong('regions'));
    expect(read('regions=ab,')).toEqual(wrong('regions'));
    expect(read('regions=a%20b')).toEqual(wrong('regions'));
    expect(read('limit.no.kommune=2.5')).toMatchObject({
      limits: { levels: { no: { kommune: 2.5 } } },
    });
    expect(read('limit.no.kommune=-1')).toEqual(wrong('limit.no.kommune'));
    expect(read('limit.NO.kommune=1')).toEqual(wrong(null));
    expect(read('limit.border=0', 'companion')).toMatchObject({ limits: { border: 0 } });
    expect(read('channelRegions=in', 'companion')).toEqual(wrong('channelRegions'));
  });
});
