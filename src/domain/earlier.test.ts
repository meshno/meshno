import { describe, expect, it } from 'vitest';
import { readFiles, siteOf } from '../../tools/site';
import { fromEarlier, readEarlier, withoutSecrets, type Earlier } from './earlier';
import { writeLink } from './link';

const real = siteOf(readFiles());
const BERGEN = '@BS8mA4wC';

function earlierOf(text: string): Earlier {
  const read = readEarlier(text);
  if (read.kind !== 'earlier') throw new Error(JSON.stringify(read));
  return read.earlier;
}
function converted(text: string): NonNullable<ReturnType<typeof fromEarlier>> {
  const result = fromEarlier(earlierOf(text), real);
  if (!result) throw new Error('outside');
  return result;
}

describe('earlier links (LINK-30 to LINK-37)', () => {
  it('converts the chapter’s example, naming the password as dropped', () => {
    const { link, dropped, notes } = converted(
      '@BS8mA4wC~c3~L1~U6~A0~Fauto~G4~X1~35~525~gx~nSkuteviken',
    );
    expect(writeLink(link)).toBe(
      'link=1&task=repeater&name=Skuteviken&codingRate=8&dutyCycle=10&txPower=22&agcResetInterval=4&femRxGain=off&loopDetect=minimal&multiAcks=0&floodMax=64&floodMaxAdvert=8&advertInterval=0&floodAdvertHours=key&unscoped=limit&unscopedHops=6&defaultRegion=none&powerSaving=on&sharePosition=pin&limit.no.landsdel=50&limit.no.fylke=25&limit.no.kommune=5&limit.no.by=25&limit.border=25&at=60.39750,5.32450',
    );
    // Limit 7, left out, had nowhere to go, and is not named.
    expect(dropped).toEqual(['password']);
    expect(notes).toEqual(['defaultRegion']);
  });

  it('drops passwords and owner info before anything else (LINK-30)', () => {
    expect(withoutSecrets('@BS8mA4wC~ga~ab~oc%0D~nX')).toEqual({
      text: '@BS8mA4wC~nX',
      dropped: ['password', 'ownerInfo'],
    });
  });

  it('leaves a preview’s link to be refused as one, not stripped as passwords', () => {
    expect(withoutSecrets('at=60.39,5.32&n=x')).toEqual({ text: 'at=60.39,5.32&n=x', dropped: [] });
  });

  it('names a border limit with nowhere to go, and not a companion’s name note (LINK-33)', () => {
    const copenhagen = converted('@_frvDpmm~53');
    expect(copenhagen.link.limits.border === undefined).toBe(copenhagen.dropped.includes('limits'));
    expect(converted(`v1~${BERGEN}~NX`).notes).toEqual([]);
  });

  it('refuses a preview’s link as one, and what is not below or stands twice (LINK-31)', () => {
    expect(readEarlier('at=60.39750,5.32450')).toEqual({ kind: 'preview' });
    expect(readEarlier('v=0&at=60.39750,5.32450')).toEqual({ kind: 'preview' });
    expect(readEarlier(`${BERGEN}~q1`)).toEqual({ kind: 'wrong', key: null });
    expect(readEarlier(`${BERGEN}~c1~c2`)).toEqual({ kind: 'wrong', key: 'c' });
    expect(readEarlier(`${BERGEN}~nA~NB`)).toEqual({ kind: 'wrong', key: 'N' });
  });

  it('refuses what the earlier site wrote and is not valid now', () => {
    for (const field of ['M0', 'U0', 't', 'tnull', 'c4', 'A61', 'F2', 'f12', 's1']) {
      expect(readEarlier(`${BERGEN}~${field}`)).toEqual({ kind: 'wrong', key: field[0] });
    }
    // A limit above today's highest fails as the page checks the limits (LINK-01).
    expect(readEarlier(`${BERGEN}~1999`)).toMatchObject({ kind: 'earlier' });
  });

  it('reads the version as LINK-24 says', () => {
    expect(readEarlier(`${BERGEN}~V2`)).toEqual({ kind: 'newer' });
    expect(readEarlier(`${BERGEN}~Vx`)).toEqual({ kind: 'wrong', key: 'V' });
  });

  it('opens a task alone as recommended now; refuses another without a place (LINK-36)', () => {
    for (const [v, task] of [
      ['v0', 'repeater'],
      ['v1', 'companion'],
      ['v2', 'update'],
    ] as const) {
      expect(writeLink(converted(v).link)).toBe(`link=1&task=${task}`);
    }
    expect(writeLink(converted('v0~gsecret').link)).toBe('link=1&task=repeater');
    expect(readEarlier('c3')).toEqual({ kind: 'wrong', key: null });
    expect(readEarlier(`v2~${BERGEN}`)).toEqual({ kind: 'wrong', key: 'v' });
  });

  it('takes `+` as a space; empty fields are passed over (LINK-34)', () => {
    expect(converted(`${BERGEN}~~nSkute+viken%C3%A5~`).link.name).toBe('Skute vikenå');
  });

  it('says that a suggestion’s name may differ, and drops a postcode', () => {
    const { link, dropped, notes } = converted(`${BERGEN}5005~NFl%C3%B8yen~L0~d5`);
    expect(link.name).toBe('Fløyen');
    expect(link.at).toEqual({ lat: 60.3975, lon: 5.3245 });
    expect(dropped).toEqual(['postcode']);
    expect(notes).toEqual(['nameMayDiffer']);
    expect(link.changed).toMatchObject({ sharePosition: 'no', defaultRegion: 'none' });
  });

  it('gives a default region the level of its number, else none (LINK-35)', () => {
    expect(converted(`${BERGEN}~d3`).link.changed.defaultRegion).toBe('kommune');
    expect(converted(`${BERGEN}~d0`).link.changed.defaultRegion).toBe('country');
    const copenhagen = converted('@_frvDpmm~d1');
    expect(copenhagen.link.at).toEqual({ lat: 55.67631, lon: 12.56838 });
    expect(copenhagen.link.changed.defaultRegion).toBe('none');
    expect(copenhagen.dropped).toEqual(['defaultRegion']);
  });

  it('carries a limit across the border to the level of that number (LINK-35)', () => {
    // Halden, by the Swedish border: its kommune limit goes to Sweden's kommun too.
    const { link } = converted('@Az3VDMw6~32~525');
    expect(link.limits.levels?.no?.kommune).toBe(2);
    expect(link.limits.levels?.se?.kommun).toBe(2);
    expect(link.limits.border).toBe(25);
  });

  it('keeps a companion’s own keys, and drops the other task’s, named together (LINK-37)', () => {
    const { link, dropped } = converted(`v1~${BERGEN}~c3~t20~s`);
    expect(writeLink(link)).toBe(
      'link=1&task=companion&limit.no.landsdel=50&limit.no.fylke=25&limit.no.kommune=0&limit.no.by=25&limit.border=0&channelRegions=out&at=60.39750,5.32450',
    );
    expect(dropped).toEqual(['repeaterSettings']);
    expect(converted(`${BERGEN}~s`).dropped).toEqual(['channelRegions']);
    expect(readEarlier(`v1~${BERGEN}~c9`)).toEqual({ kind: 'wrong', key: 'c' });
  });

  it('uses `$` for a companion’s place, dropped beside `@`', () => {
    expect(converted('v1~$BS8mA4wC').link.at).toEqual({ lat: 60.3975, lon: 5.3245 });
    expect(converted(`v1~${BERGEN}~$BS8mA4wC`).dropped).toEqual(['companionPlace']);
  });

  it('is nothing outside every country (ZONE-05)', () => {
    expect(fromEarlier(earlierOf('@AAAAAAAA'), real)).toBeNull();
  });
});
