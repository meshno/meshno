// `Why regions` and `About` (UI-90, UI-91), from the earlier site's, as far as they hold for this
// one. They load with the pages, not with the first paint (README, "Budgets").
export const pageTexts = {
  why: 'Why regions',
  about: 'About',
  back: '‹ Back to the configurator',
  whyPage: {
    title: 'Why regions',
    intro: [
      'On MeshCore, every repeater that hears a message repeats it: the message floods. All who hear each other share the airtime, and there is little of it. A repeater listens before it sends and waits a random moment, but two that cannot hear each other can still send at once. The messages collide, and whoever hears both may get neither.',
      'A chat about the fish in a local river is worth something to those who live by it, and nothing two countries away. Since version 1.10.0 a message can be scoped to a region: only repeaters that have the region repeat it. Everyone else is spared the airtime.',
    ],
    reach: 'How far a message reaches',
    reachFor: (place: string) =>
      `A message from ${place}, by the region it is scoped to. Press one to see it on the map, sped up three times. The mesh is simulated: its repeaters are invented.`,
    level: (name: string, level: string) => `${name} (${level})`,
    all: (country: string) => `all of ${country}`,
    none: '(none)',
    /** What is shown on the map (UI-90). */
    demo: {
      you: 'You',
      friend: 'Your friend',
      lostHere: 'Lost here',
      trip: (from: string, to: string) =>
        `A direct message takes a known path and needs no region, but it shares the air with everyone else’s messages. Follow one from ${from} to a friend in ${to}. Both times the others write the same; only how far their messages spread differs. This one is an illustration, not a simulation:`,
      hops: (of: number) => `of ${String(of)} hops made`,
      arrived: 'It arrived. The others’ messages stayed in their own regions.',
      lost: 'It was lost: a message from elsewhere came at the same moment, and they collided.',
      scoped: 'With regions',
      unscoped: 'Without regions',
      other: (name: string, repeated: number, airtime: string, lost: number) =>
        `${name}: ${String(repeated)} repeats, ${airtime}, ${String(lost)} lost.`,
      limit: 'See a message without a region:',
      limited: 'With the limit',
      unlimited: 'Without it',
      repeated: (repeaters: number) =>
        repeaters === 1 ? 'repeater repeated it' : 'repeaters repeated it',
      airtime: (ms: number) => {
        const seconds = Math.round(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        return `${minutes > 0 ? `${String(minutes)} min ` : ''}${String(seconds % 60)} s`;
      },
      airtimeAbout: 'of airtime, all repeaters added up',
      collisions: (copies: number) =>
        copies === 1 ? 'copy lost in collisions' : 'copies lost in collisions',
      abroad: (countries: string) => `It has crossed the border into ${countries}.`,
    },
    noneAbout:
      'Without a region nothing tells it to stay in the area, so it goes on, across borders too, for as long as repeaters repeat it.',
    cooperationTitle: 'Regions require cooperation',
    cooperation: [
      'A repeater repeats a scoped message only if it has the region itself. If your neighbour’s does not, your message stops there, and those behind it hear nothing unless another repeater reaches them.',
      'So neighbours need the same regions, under the same names. MeshNO gives every repeater the ones for where it stands, from one shared list.',
    ],
    limitTitle: (hops: number) => `${String(hops)} hops, then stop`,
    limit: (hops: number) =>
      `A repeater repeats a message without a region only if it has made fewer than ${String(hops)} hops (set flood.max.unscoped ${String(hops)}). Your neighbourhood still hears everything, also from those who have not set a region yet. Messages scoped to a region are not affected, and neither are direct messages once their path is known.`,
    startTitle: 'Get started',
    start:
      'Put a pin where your repeater stands, or search for the place. MeshNO works out its regions and sends them over USB with the rest of its settings, or over the mesh to a repeater already up. For your companion, Companion lists the channels for where you are.',
  },
  /** What each country's file says (UI-92). */
  countriesPage: {
    title: 'Countries',
    intro:
      'What MeshNO sets on a repeater is decided country by country, by the people who use MeshCore there. This is what each has chosen.',
    choose: 'Country',
    tabs: {
      regions: 'Regions',
      names: 'Names',
      channels: 'Channels',
      settings: 'Settings',
      about: 'About',
    },
    compare: {
      choose: 'Compare',
      about: 'Where the countries differ. The rest is the same in all of them.',
      aboutAll: 'Everything, with what differs marked.',
      all: 'Show what is the same too',
      differing: 'Show only what differs',
      what: 'What',
      regions: 'Regions',
      names: 'Names of repeaters',
      hops: 'Hop limit, messages without a region',
      timing: 'Delays',
      ownTiming: 'its own',
      usualTiming: 'as in the table',
      place: 'place',
      or: ' or ',
    },
    naming: {
      loading: 'Loading the names…',
      failed: 'The names did not load. Try again in a while.',
      always: (country: string) => `Always the same in ${country}.`,
      code: ([first = '', ...others]: string[]) =>
        [
          `The code of its ${first}`,
          ...others.map((one) => `or of its ${one} if there is none`),
        ].join(', ') + '.',
      place: 'Where it stands, for people to read.',
      more: 'More names given there',
      from: 'What MeshNO suggests for the place',
      zone: (label: string, shared: number | null) =>
        shared === null
          ? `The name of its ${label}.`
          : `The name of its ${label}, unless ${String(shared)} or more have the same.`,
      /** By how large it is at least (CTRY-84). */
      nearest: (rank: number | null, km: number | null, notNamed: string | null) =>
        [
          `The nearest ${rank === null || rank > 2 ? 'place' : rank === 2 ? 'town or village' : 'town'}`,
          km === null ? '' : ` within ${String(km)} km`,
          notNamed === null ? '' : `, but not one with the name of its ${notNamed}`,
          '.',
        ].join(''),
      other: 'The first of them that gives a name is used. You can always type another.',
      limits: 'What fits',
      bytes: (most: number) =>
        `At most ${String(most)} bytes: a plain letter is one, a letter such as å, ö or é two.`,
      refused: 'A repeater does not take [ ] \\ : , ? or *.',
      capitals: 'The place is in capitals.',
    },
    channels: {
      intro:
        'The channels to use there, each scoped to a region. They are public: anyone who knows the name can read them.',
      forPlace: 'See the channels for a place',
      loading: 'Loading the channels…',
      failed: 'The channels did not load. Try again in a while.',
      all: (region: string) => `For all of ${region}`,
      every: (label: string) => `One for each ${label}`,
      such: (count: number, some: string[]) => `${String(count)}, as ${some.join(', ')}`,
      /** CHAN-23, CHAN-24. */
      others: (count: number) =>
        count === 1
          ? 'One more shares the channel of another region of the same name.'
          : `${String(count)} more share the channel of another region of the same name.`,
      own: (label: string) => `the ${label} you are in`,
      first: 'the first your place has of',
      roam: (advice: string) => `If you travel, ${advice}.`,
      none: 'no region',
    },
    regions: {
      level: 'Kind of region',
      as: (label: string, name: string) => `${label}, as ${name}`,
      loading: 'Loading the regions…',
      failed: 'The regions did not load. Try again in a while.',
      search: (count: number) => `Search ${String(count)} regions`,
      none: 'None of them.',
      all: '‹ All of them',
      hint: 'Press the map, or search, to see which regions a repeater gets there.',
      again: 'Drag the pin, or press another place on the map.',
      unpin: '‹ All regions of the country',
      every: (country: string) => `All regions of ${country}`,
      given: (count: number) =>
        `A repeater here gets ${String(count)} ${count === 1 ? 'region' : 'regions'}.`,
      outside: (countries: string) => `No regions here: MeshNO covers ${countries}.`,
      start: 'New repeater here',
      copy: 'Copy',
      copied: 'Copied',
      copyLink: 'Copy link',
      /** One region, for whoever comes by a link to it (UI-101). */
      is: (country: string, level: string) => `A MeshCore region in ${country} (${level}).`,
      scoped: (name: string) =>
        `MeshCore passes text messages from radio to radio, and repeaters carry them further. Only those that have ${name} repeat a message scoped to it. So it reaches this area, and the airtime elsewhere is left free.`,
      system: (country: string, names: string) =>
        `It is one part of a shared system. Regions lie inside one another, from the smallest up to all of ${country} and beyond (${names}), and a repeater carries those for where it stands.`,
      setUp: 'Set up a node here',
      setUpAbout: 'It begins with a pin in the middle of the region. Move it to where the node is.',
      companion: 'Companion here',
      who: 'Which repeaters carry it',
      within: 'It is within',
      contains: (count: number) => `It contains ${String(count)}`,
      inside: 'Every repeater inside it carries it.',
      near: (km: number, abroad: number) =>
        abroad === 0
          ? `So does one up to ${String(km)} km outside it.`
          : abroad === km
            ? `So does one up to ${String(km)} km outside it, across a border too.`
            : `So does one up to ${String(km)} km outside it, or ${String(abroad)} km across a border.`,
      abroad: (km: number) => `So does one across a border, up to ${String(km)} km away.`,
      radius: (km: number) => `So does one up to ${String(km)} km from its middle.`,
      beside: (label: string, km: number) =>
        `So does one in a ${label} up to ${String(km)} km from it.`,
      nearest: 'A repeater carries the one nearest to it. The lines show where that changes.',
      always: (country: string, names: string) =>
        `Every repeater in ${country} also carries ${names}.`,
    },
    settingsAbout: (country: string) =>
      `What a repeater in ${country} gets. What ${country} has decided for itself is marked. The rest is what MeshNO uses where a country has not chosen.`,
    groups: {
      radio: 'Radio',
      power: 'Power and receiving',
      floods: 'How far messages go',
      adverts: 'Adverts',
      rest: 'The rest',
    },
    names: {
      frequency: 'Frequency',
      bandwidth: 'Bandwidth',
      spreadingFactor: 'Spreading factor',
      codingRate: 'Coding rate',
      dutyCycle: 'Duty cycle',
      txPower: 'Power',
      unscopedHops: 'Hop limit for those',
      agcResetInterval: 'Gain reset',
      advertInterval: 'Zero-hop adverts, every',
      floodAdvertHours: 'Flood adverts, every',
    } as Partial<Record<string, string>>,
    units: {
      frequency: 'MHz',
      bandwidth: 'kHz',
      dutyCycle: '%',
      txPower: 'dBm at the chip',
      agcResetInterval: 'seconds',
    } as Partial<Record<string, string>>,
    /** In more words than where they are chosen. */
    values: {
      unscoped: {
        limit: 'repeated, up to a hop limit',
        pass: 'repeated',
        drop: 'not repeated',
      },
      multiAcks: { 0: 'off', 1: 'on' },
      sharePosition: { pin: 'yes, where the pin is', gps: 'yes, from its GPS', no: 'no' },
    } as Partial<Record<string, Partial<Record<string, string>>>>,
    byKey: (hours: string) => `${hours} hours, by the repeater’s key`,
    none: 'none',
    from: 'From',
    limits: 'The band’s limits',
    band: (band: readonly number[], duty: number | null, erp: number | null) =>
      [
        `${band.map(String).join('–')} MHz`,
        ...(duty === null ? [] : [`at most ${String(duty)} % of the time`]),
        ...(erp === null ? [] : [`and ${String(erp)} dBm`]),
      ].join(', '),
    timing: 'Timing',
    timingAbout:
      'The delays by how many neighbours a repeater hears. A new one starts at the first row and is tuned where it stands.',
    community: 'Where to ask',
    wrong: 'Something wrong?',
    wrongAbout: 'If this is not what your country has agreed on, tell us, or correct it yourself.',
    report: 'Report it on GitHub',
    reportAbout: 'In your own words. It takes an account there.',
    reportUrl: (source: string, country: string, part: string) =>
      `${source}/issues/new?${new URLSearchParams({
        template: 'correction.yml',
        title: `${country}, ${part}: `,
        country,
      }).toString()}`,
    correct: 'Correct it in the editor',
    correctAbout:
      'The easiest way: change what is wrong in a form, and send it to us by email or on GitHub.',
    editFile: (file: string) => `Edit ${file} on GitHub`,
    editFileAbout: 'For who knows JSON and pull requests.',
    changes: 'See what has changed',
    mail: (address: string, country: string, part: string) =>
      `${address}?subject=${encodeURIComponent(`MeshNO: ${country}, ${part}`)}`,
    raw: 'The whole file, for making one for another country:',
  },
  aboutPage: {
    countries: 'What each country has chosen →',
    title: 'About MeshNO',
    intro: [
      'MeshNO is made by Norwegian MeshCore users, with help from the Swedish and Danish communities, for anyone putting up a repeater in Norway, Sweden, Denmark and Finland: NO for Norden, the Nordic countries. It is a community tool, not part of the MeshCore project. It gives every node it sets up a readable name and the same regions as its neighbours. Without that, each repeater ends up with its own improvised set.',
    ],
    /** What is sent where (MAP-83, LINK-10). */
    sent: (host: string) =>
      `The page runs in your browser and nowhere else. There is no server behind it. It talks to your radio directly, over USB, or over Bluetooth through your companion, and what you type goes to the radio and no further, unless you share the link to your setup, which never carries passwords. The only outside service is the map, from ${host}: like any map, it sees your address and which part of it you are looking at. Your browser remembers your theme, and a repeater’s admin password if you tick the box to remember it. That is kept as typed, unencrypted, for that repeater and in this browser only; untick the box to forget it.`,
    testedTitle: 'Tested with',
    tested:
      'A Heltec V4 as a repeater and a Heltec V3 as a companion, with MeshCore 1.18.0, over USB from Chromium on a computer: a new repeater set up, and a running one read, tuned and updated over the mesh. Not tried on a radio yet: Bluetooth, and Android. Tell us how it goes.',
    timingTitle: 'Timing',
    timing:
      'MeshNO tunes repeaters automatically, and the whole network benefits: the delays are set from the neighbours the repeaters themselves report, not from guesses. The table shows what MeshNO sets, by how many neighbours the repeater has heard in the last four days with a signal above 0 dB. A new repeater starts at the first row and is tuned once it stands where it will stay. A repeater that has not been up for long has no full list of neighbours, so MeshNO asks it to discover them, in two to four rounds.',
    timingHead: ['Neighbours', 'txdelay', 'direct.txdelay', 'rxdelay'],
    from: (low: number, high: number | null) =>
      high === null
        ? `${String(low)}+`
        : low === high
          ? String(low)
          : `${String(low)}–${String(high)}`,
    countryTitle: (country: string) => `MeshCore in ${country}`,
    reviewed: (date: string) => `Last reviewed ${date}.`,
    mistakeTitle: 'Found a mistake?',
    mistake: 'A wrong kommune, a step that does not work or a clumsy translation.',
    email: 'Send us an email →',
    contact: 'mailto:meshno.cloning239@passmail.com',
    earlier: 'Earlier versions of MeshNO are still online:',
    earlierUrls: [
      ['version 1', 'https://meshno.github.io/v1/'],
      ['version 2', 'https://meshno.github.io/v2/'],
    ],
    thanksTitle: 'Thanks to',
    thanks: [
      { what: 'The map', who: 'OpenStreetMap contributors, through VersaTiles' },
      { what: 'Land cover', who: 'ESA WorldCover (CC BY 4.0)' },
      { what: 'Hills and mountains', who: 'Mapterhorn' },
      { what: 'Built with', who: 'Svelte, with MapLibre drawing the map' },
      { what: 'Channels’ codes', who: 'lean-qr by David Evans' },
      { what: 'Talking to your radio', who: 'MeshNO’s own code, from the MeshCore source' },
      { what: 'Type', who: 'IBM Plex' },
    ],
    sourcesTitle: (country: string) => `${country}’s data`,
    licencesTitle: 'Licences of the code it is built with',
    version: (version: string) => `MeshNO ${version}, under the GNU AGPL, version 3 only.`,
    source: 'Source code, and how to help',
    sourceUrl: 'https://github.com/meshno/meshno',
  },
};
