// `Why regions` and `About` (UI-90, UI-91), from the earlier site's, as far as they hold for this
// one. They load with the pages, not with the first paint (README, "Budgets").
/** What the steps of the story say of its place. */
interface Told {
  place: string;
  region: string;
  far: { name: string; km: number; hops: number } | null;
  gap: { name: string; region: string; all: number } | null;
}

export const pageTexts = {
  why: 'Why regions',
  about: 'About',
  back: '‹ Back to the configurator',
  /** The simulated mesh's messages (MAP-100). */
  log: {
    title: 'Messages',
    about: 'A simulation. Press a message to see its path and its region.',
    setup: 'How the mesh is set up',
    before: 'Before regions',
    after: 'With regions',
    head: ['From', 'Type', 'Route', 'Repeated', 'Hops'],
    /** The firmware's words for what a packet is and how it goes. */
    channel: 'channel',
    dm: 'DM',
    direct: 'direct',
    flood: 'flood',
    close: 'Close',
    /** How busy the air is (MAP-101). */
    air: {
      average: (percent: number) =>
        `The air is busy ${percent < 1 ? 'less than 1' : String(percent)} % of the time`,
      waiting: 'How busy the air is',
      show: 'Show on map',
      hide: 'Hide',
      over: 'over about the last minute',
      hill: (metres: number) => `On a hill, ${String(metres)} m up.`,
      town: 'Among houses.',
      neighbours: (count: number) =>
        `It hears ${String(count)} ${count === 1 ? 'repeater' : 'repeaters'}.`,
      busy: 'Its air is busy',
      busyAbout:
        'It hears someone send, or sends itself. Meanwhile it has to wait, and what comes at the same time collides.',
      own: 'It sends itself',
      ownAbout: (limit: number) =>
        `The limit is ${String(limit)} % over time. It can save up what it may send in an hour.`,
      left: 'Left of its allowance',
      leftAbout: 'When it is used up, it stops sending until there is some again.',
    },
    /** Of one to a channel. */
    toChannel: 'A message to a channel.',
    routes: {
      flood: 'It floods without a region: every repeater that hears it may repeat it.',
      region: (name: string) => `It floods in ${name}: only repeaters with that region repeat it.`,
    },
    longest: 'Longest path:',
    path: 'Path:',
    counts: (repeated: number, hops: number) =>
      `repeated ${String(repeated)}, ${String(hops)} ${hops === 1 ? 'hop' : 'hops'}`,
    /** A conversation step by step: what the firmware has each companion do, and why. */
    steps: {
      textFlood: (from: string) => `${from} sends a text. It knows no path yet, so it floods.`,
      textDirect: (from: string) => `${from} sends a text along the path it knows.`,
      againFlood: (from: string, attempt: number) =>
        `No ack came in time. ${from} tries again (${String(attempt)}), by flood.`,
      againDirect: (from: string, attempt: number) =>
        `No ack came in time. ${from} tries again (${String(attempt)}), along the path it has learnt.`,
      pathFlood: (from: string, attempt: number) =>
        `${from} has ${attempt > 1 ? `try ${String(attempt)}` : 'the text'}, and floods back an ack with the path it came by.`,
      pathDirect: (from: string, to: string) =>
        `${from} knows the path now, and tells ${to} the path back, directly.`,
      ackFlood: (from: string) => `${from} has the text. It knows no path, so its ack floods.`,
      ackDirect: (from: string) =>
        `${from} has the text, and acks along the path, twice, as it has multi-acks on.`,
    },
    conversation: 'Direct messages',
    /** On the arrow of a step. */
    arrows: {
      text: (attempt: number) => (attempt > 1 ? `Text, try ${String(attempt)}` : 'Text'),
      pathFlood: 'Ack with the path',
      pathDirect: 'The path back',
      ack: 'Ack',
    },
    apart: (km: string) => `${km} km apart`,
    outcomes: {
      underWay: 'On its way',
      acked: 'Arrived, and acked',
      arrived: 'Arrived',
      lost: 'Did not arrive',
      /** At no repeater: others were sending. */
      unheard: 'No repeater got it: it collided with other packets',
    },
  },
  /** `Why regions` as it is told on the map, a step at a time (UI-90). */
  story: {
    you: 'You',
    message: 'Anyone fishing by the river tonight?',
    previous: 'Previous',
    next: 'Next',
    explore: 'See it live',
    again: 'Tell the story again',
    watchAgain: 'Watch again',
    paused: 'Paused. Press anywhere to go on.',
    skip: 'Skip',
    scene: (at: number, title: string) => `Go to ${String(at)}: ${title}`,
    progress: (at: number, of: number) => `Step ${String(at)} of ${String(of)}`,
    count: (repeaters: number) =>
      repeaters === 1 ? 'repeater has repeated it' : 'repeaters have repeated it',
    reached: (countries: string) => `It has crossed the border into ${countries}.`,
    without: 'No region',
    withRegion: (region: string) => (region ? `Scoped to ${region}` : 'With a region'),
    /** At the far end, on the map. */
    farName: ({ name, km }: { name: string; km: number }) => `${name}, ${String(km)} km`,
    elsewhere: (all: number) => `Without a region: ${String(all)}`,
    mended: 'Now it has its regions, and repeats the message.',
    repeaters: 'repeaters',
    own: 'Have a repeater?',
    /** Each a title and lines, which are shown one at a time as it plays. */
    steps: {
      companion: {
        title: () => 'You send a message',
        lines: ({ place }: Told) => [
          `You are in ${place || 'town'}.`,
          'Your companion is the radio paired to your phone. With it you ask in a channel if anyone is fishing by the river tonight.',
          'It is only for people nearby. How far will it go?',
        ],
      },
      repeater: {
        title: () => 'A repeater repeats it',
        lines: () => [
          'A companion alone does not reach far.',
          'So there are repeaters: radios on roofs and hills.',
          'One that hears your companion repeats the message.',
        ],
      },
      flood: {
        title: () => 'The message floods',
        lines: () => [
          'Every repeater that hears it repeats it, once.',
          'Without a region, nothing tells it to stay nearby.',
          'Every repeat takes airtime, which all nodes share. Two at once can collide.',
        ],
      },
      far: {
        title: ({ far }: Told) => (far ? `${String(far.km)} km away` : 'Far away'),
        lines: ({ far }: Told) => [
          far
            ? `After ${String(far.hops)} hops, repeater to repeater, your message reaches ${far.name}.`
            : 'Your message reaches repeaters far away.',
          'It is of no use there, but it is repeated all the same.',
          'While a repeater transmits, it cannot hear the nodes near it.',
          'Can the message be told where to stop?',
        ],
      },
      region: {
        title: () => 'Scope it to a region',
        lines: ({ region }: Told) => [
          `Yes. The same message, now scoped to ${region || 'a region'}.`,
          'A region is the name of an area.',
          'Only repeaters that have the region repeat it. Others may hear it, but do not repeat it.',
        ],
      },
      choose: {
        title: () => 'You choose how far',
        lines: () => [
          'You set the region scope on each channel.',
          'A wider region reaches more people, and takes more airtime from everyone.',
        ],
      },
      gap: {
        title: () => 'One repeater can stop it',
        lines: ({ gap }: Told) => [
          `This message is scoped to ${gap?.region ?? 'a region'}. ${gap?.name ?? 'One repeater'} has no regions set up yet.`,
          'It hears the message and does not repeat it, so from there it goes no further.',
        ],
      },
      end: {
        title: () => 'It works when repeaters have their regions',
        lines: () => [
          'MeshNO finds the regions for the place where your repeater stands, and puts them in its settings with the rest.',
        ],
      },
    },
  },
  whyPage: {
    title: 'Why regions',
    intro: [
      'On MeshCore, every repeater that hears a message repeats it: the message floods. Since version 1.10.0 a message can be limited to a region, known as scoping: only repeaters that have that region repeat it. The point is to cut needless use of airtime, and to leave a network that is more stable and more predictable.',
      'How best to divide an area into regions depends on local conditions. MeshNO uses each country’s own: cities, kommuner, fylker and landsdeler in Norway; cities, kommuner and län in Sweden; kommuner and regioner, with the postcodes the Danes use, in Denmark. With those, anyone can limit how far their own messages reach, in regions people there already know well.',
    ],
    reach: 'How far a message reaches',
    reachFor: (place: string) => `by the region it is tagged with, for a node in ${place}.`,
    lookupLink: 'Find the regions for your place ↓',
    level: (name: string, level: string) => `${name} (${level})`,
    all: (country: string) => `all of ${country}`,
    none: '(none)',
    noneAbout:
      'The last one is a message sent with no region at all: nothing tells it to stay in the area, so it goes on, across borders too, for as long as repeaters repeat it.',
    sections: [
      {
        title: 'The problem',
        text: [
          'Airtime is the one thing every node on the mesh shares, and there is very little of it. Two nodes transmitting at the same moment can collide, and a node that hears both may get neither message. Nobody acks a message to a channel, so its sender never finds out. A repeater that is transmitting is also not listening: every second it spends forwarding your message is a second it cannot hear anyone else’s.',
          'A great many messages on the MeshCore network are sent far beyond the area where they have any value. Those forwarded packets cause needless collisions further out on the network, in areas where they are of no use to anyone. This is part of the reason so many people experience an unstable network where messages often do not get through, even where they are well covered by repeaters.',
        ],
      },
      {
        title: 'The fish in the river',
        text: [
          'A neighbourhood chat about the fish stock in a local river in Norway is worth something to the people who live by it. It is worth nothing in the Netherlands. Sent without a region it can go that far all the same, until repeaters that drop such messages stop it, spending needless airtime on every repeater that repeats it.',
        ],
      },
      {
        title: 'Regions and scoping are the answer',
        text: [
          'Scoping messages to specific regions is the mechanism the MeshCore developers built to bring the problems above under control. When the repeaters in your area are set up with regions as shown on this page, you can decide for yourself how far the messages in your group chats and channels reach. You can have a neighbourhood chat that stays inside the kommune, perhaps a chat for the whole fylke, and so on. You do everyone else on the network a favour by limiting how far your messages reach.',
        ],
      },
      {
        title: 'Regions require cooperation',
        text: [
          'Scoping only works if the repeaters along the way carry the region and allow floods for it. A message tagged with a name a repeater does not know is dropped, not forwarded — so how far your own message goes depends on what your neighbours have set up. That is why the region names should be aligned, and why there is one shared list rather than a hundred improvised ones.',
          'The Netherlands, Denmark and Sweden each already have a shared list. Matching your neighbours is worth more than being right alone.',
        ],
      },
      {
        title: 'What it means for your repeater',
        text: [
          'A repeater relays only for the regions it has set up. Without regions it still repeats messages that carry none, but every message scoped to your area stops at it, so the people around you cannot use it for local chats. MeshNO works out the regions for where the repeater stands and sends them with the rest of its settings. It is done for you.',
        ],
      },
    ],
    limitTitle: (hops: number) => `${String(hops)} repeaters, then stop`,
    limit: (hops: number) => [
      `MeshNO also sets a limit on messages sent without any region: a repeater repeats one only while fewer than ${String(hops)} repeaters have already done so (set flood.max.unscoped ${String(hops)}). Your neighbourhood still hears everything, including someone whose companion has no region scope set yet; what stops is the same message being relayed across the whole country. Messages that carry a region are not affected, and neither are direct messages once their path is known.`,
      'This is the soft version of what the Netherlands did. They have repeaters drop every message without a region (region denyf *), which cuts off anyone not yet set up. The limit cuts off nobody nearby, and each repeater can change it on its own.',
    ],
    lookupTitle: 'Look up the regions for a place',
    lookupAbout:
      'Just want the answer? Type a postcode or a place to see the regions a node there should carry, and the lines that set them.',
    lookupAt: (place: string) => `The regions for ${place}`,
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
