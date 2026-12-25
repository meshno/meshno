// Every text of the interface. A translation is another file of the same shape (README, "Code").
import type { NameProblem } from '../domain/names';
import type { CustomProblem } from '../domain/plan';
import type { Changed } from '../domain/settings';

const km = (value: number): string => `${value < 10 ? value.toFixed(1) : value.toFixed(0)} km`;

export const en = {
  km,
  /** The countries of a sentence, as the language joins them. */
  list: (names: string[]): string => new Intl.ListFormat('en-GB').format(names),
  frame: {
    startOver: 'MeshNO, start over',
    why: 'Why regions',
    countries: 'Countries',
    about: 'About',
    tasks: 'Task',
    back: 'Back',
    theme: { system: 'Theme: as the system', light: 'Theme: light', dark: 'Theme: dark' },
    loading: 'Loading the country’s data…',
    failed: 'Some data did not come.',
    retry: 'Try again',
    map: 'Map',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    mapFailed:
      'The map’s background did not come. Regions are drawn without it, and it is tried again.',
    noMap: 'This browser cannot draw the map. Everything works without it.',
  },
  start: {
    titleBefore: 'MeshCore node configurator for',
    about: (levels: string) =>
      `The aim of the configurator is to make the network faster and more reliable by standardising node names and by scoping traffic to regions drawn from each country's own geography: ${levels}. MeshNO works over USB, Bluetooth and LoRa remote admin.`,
    question: 'What do you want to configure?',
    new: 'New repeater',
    newAbout: 'over USB',
    existing: 'Existing repeater',
    existingAbout: 'via companion',
    companion: 'Companion',
    companionAbout: 'set up channels',
    pictureCredit: '© OpenStreetMap, ESA WorldCover, Mapterhorn',
  },
  steps: {
    place: 'Place',
    name: 'Name',
    regions: 'Regions',
    send: 'Send',
    connect: 'Connect',
    pick: 'Pick',
    review: 'Review',
  },
  settled: (count: number) => `${String(count)} regions`,
  find: {
    title: 'Where will your repeater stand?',
    about:
      'A repeater passes messages on for everyone near it. It needs a place, a name and the regions it serves.',
    needs:
      'You need the board, a USB data cable and this computer. The page sends the settings over USB at the end.',
    noSerial:
      'This browser cannot reach USB ports. You can make the plan here and copy the commands, but to send them use Chrome or Edge on a computer.',
    arrived: 'Board just arrived? Get Repeater firmware on it first',
    /** `mhz` is the country's band, where a place is chosen already; else it is not named. */
    arrivedSteps: (mhz: number | null): string[] => [
      `Screw on the antenna made for ${mhz === null ? 'its' : `the ${String(mhz)} MHz`} band before the board gets power. Sending without one can damage the radio.`,
      'Check that it runs MeshCore Repeater firmware, 1.16 or newer, not Companion or Room server, and made for your exact board: a Heltec V3 is not a V4. If not, flash it with the MeshCore flasher. A board with an nRF52 chip needs its DFU mode for that.',
      'Not sure what it runs? Go on: the send step reads it.',
      'If it ran other firmware, such as Meshtastic or a companion, erase it first in the flasher.',
      'Close the flasher before you go on: only one page can use the port at a time.',
      'Use a USB cable that carries data. Some cables only charge. If the computer asks for a driver, install CP210x or CH340, whichever your board has.',
      'The first start after flashing takes longer: an ESP32 board prepares its storage.',
      'Set it up here on the desk, then mount it where it will stand.',
    ],
    label: 'Place, postcode or coordinate',
    or: 'or',
    device: 'Use my location',
    pick: 'Pick on the map',
    picking: 'Press the map where it will stand.',
    cancel: 'Cancel',
    done: 'Done',
    example: (place: string, coordinates: string) => `For example ${place}, or ${coordinates}`,
    supported: (countries: string) => `MeshNO covers ${countries}.`,
    none: 'Nothing found.',
    more: 'There are more. Type more of the name.',
    count: (n: number, label: string) => `${String(n)} ${label}${n === 1 ? '' : 's'}`,
    refused: (countries: string) => `That is outside ${countries}. MeshNO suggests nothing there.`,
    searching: 'Loading the names…',
    noDevice: 'Your device gave no position. Search instead.',
    put: (name: string) => `The place is ${name}.`,
  },
  place: {
    title: 'Is this where it will stand?',
    coordinate: 'Coordinate',
    move: 'Change the location',
    moving: 'Drag the pin, or press the map.',
    yes: 'Yes, it stands here',
    again: 'Search again',
  },
  naming: {
    title: 'Name the repeater',
    label: 'Place, as people nearby call it',
    bytes: (bytes: number, most: number) => `${String(bytes)} of ${String(most)} bytes`,
    whole: 'The whole name',
    suggested: 'Suggested from the place. You can type another.',
    typed: 'Typed by you. It stays if the pin moves.',
    useSuggested: (part: string) => `Use the suggestion: ${part}`,
    emptyTitle: 'Type a place to continue',
    empty: 'The hill, street or part of town that people nearby know.',
    problems: {
      'no place': 'Type a place.',
      'too long': 'It is too long.',
      character: 'It has one of [ ] \\ : , ? *, which a repeater does not take.',
      control: 'It has a character that cannot be seen.',
      prefix: 'Leave out what is in front already.',
    } satisfies Record<NameProblem, string>,
    share: 'Share its position with others',
    shareNo: 'No',
    shareNoAbout: 'Adverts have no position, or 0, 0 from a board without GPS support.',
    sharePin: 'From the pin',
    sharePinAbout: (at: string) => `Adverts say ${at}.`,
    shareGps: 'From its GPS',
    shareGpsAbout: 'Adverts say where its own GPS has it.',
    recommended: 'recommended',
    owner: 'Owner info',
    ownerExample: 'e.g. callsign / 6 dBi omni, 22 dBm / solar',
    ownerLead: 'Contact / antenna and transmit power / power supply.',
    ownerAbout:
      'Then others who hear the repeater can reach you if it causes trouble. Anyone can read it without logging in, so give a contact you are fine sharing in public, such as a callsign or your name on Discord, not a phone number or address. | is a new line.',
    ownerLong: 'It is longer than 119 bytes, or has a character that cannot be seen.',
    next: 'Continue to regions',
  },
  regions: {
    title: 'Resulting regions it serves',
    about:
      'A message can carry a region, so that it travels only where it is meant for. This repeater passes on the messages of the regions below. Pressing one only shows it on the map.',
    edit: 'Edit',
    close: 'Close',
    show: 'show on the map',
    every: 'All regions of the country on the map →',
    limits: 'Limits',
    inside: 'inside',
    always: 'always',
    near: (distance: number) => `neighbour, ${km(distance)}`,
    point: (distance: number) => `${km(distance)} away`,
    closest: (distance: number) => `the closest, ${km(distance)}`,
    across: 'across the border',
    country: 'country',
    unscoped: 'Messages without a region',
    default: 'Default region',
    none: 'none',
    noneHere: 'This place has none of that kind, so none is set.',
    custom: 'Custom',
    customAbout: 'A name outside the country’s scheme goes here, such as a group’s own region.',
    add: 'Add',
    remove: 'Delete',
    customProblems: {
      form: 'Use 1 to 30 letters, digits, - and _.',
      there: 'It is there already.',
      ours: 'That is one of the country’s own. Change the limits instead.',
    } satisfies Record<CustomProblem, string>,
    tooMany: (count: number) =>
      `${String(count)} regions are more than the 32 that a repeater holds.`,
    next: 'Continue to send',
  },
  limits: {
    title: 'Limits',
    about:
      'A repeater near a border also carries messages for the region on the other side. This is how near it has to be, for this repeater alone. 0 turns one off.',
    border: 'Neighbouring country',
    warn: 'This takes in much more than is usual. Use it only if you know that the repeater reaches there.',
    back: 'Back to the defaults',
    range: (most: number) => `Give 0 to ${String(most)} km. Until then the limit stays as it was.`,
    follow: 'The rows follow as you change them, and the map with them.',
    done: 'Done',
  },
  settings: {
    recommended: 'recommended',
    fromCountry: (country: string, source: string) => `From ${country}: ${source}`,
    notSent: 'not sent',
    names: {
      codingRate: 'Coding rate',
      agcResetInterval: 'Gain reset, seconds',
      femRxGain: 'Front-end receive gain',
      rxGain: 'Boosted receive gain',
      pathHashMode: 'Path hash',
      loopDetect: 'Loop detection',
      multiAcks: 'Double acknowledgements',
      defaultRegion: 'Default region',
      unscoped: 'Messages without a region',
      unscopedHops: 'Their hop limit',
      dutyCycle: 'Duty cycle, %',
      advertInterval: 'Zero-hop adverts, minutes',
      floodAdvertHours: 'Flood adverts, hours',
      floodMax: 'Hop limit, all floods',
      floodMaxAdvert: 'Hop limit, adverts',
      powerSaving: 'Power saving',
      guestPassword: 'Guest password',
      sharePosition: 'Share its position',
      txPower: 'Power, dBm',
    } as Partial<Record<keyof Changed, string>>,
    values: {
      limit: 'limit',
      pass: 'pass',
      drop: 'drop',
      none: 'none',
      country: 'the country',
      key: 'by its key',
      0: '0',
    } as Record<string, string>,
    off: 'off',
    hops: (count: number) => `at most ${String(count)} ${count === 1 ? 'hop' : 'hops'}`,
    noLimit: 'no limit',
    pathHash: (bytes: number, hops: number) => `${String(bytes)}-byte · ${String(hops)} hops`,
    /** A hop limit of 0. */
    noHops: {
      floodMax: 'repeats no floods',
      floodMaxAdvert: 'repeats no adverts',
      unscopedHops: 'repeats none of them',
    },
    dutyWarning: (most: number, low: number, high: number) =>
      `Above ${String(most)} %, the limit of ${String(low)}–${String(high)} MHz.`,
    dropWarning: 'This cuts off everyone who has not set regions.',
    advertOff: 'It sends one when it starts all the same.',
  },
  existing: {
    title: 'Change a repeater without climbing up to it',
    newBoard: 'For a repeater that is already set up and running. Setting up a new board?',
    useNew: 'Use New repeater',
    overUsb: ', over USB.',
    about:
      'Reach it over the mesh through your own companion radio. The page reads its settings, shows what would change, and sends only that.',
    needs: [
      [
        'Your companion radio, in reach of the repeater',
        ', directly or through other repeaters. Disconnect it in the MeshCore app first, or turn off your phone’s Bluetooth: the radio takes one connection at a time.',
      ],
      ['The repeater’s admin password', ', the one set when it was configured.'],
      [
        'Chrome or Edge',
        ', on a computer, or Chrome on Android. iPhone browsers cannot connect to a radio.',
      ],
      [
        'A repeater on MeshCore 1.15 or newer',
        ', EasySkyMesh included. Older ones need new firmware first.',
      ],
    ],
    bluetooth: 'Connect by Bluetooth',
    usb: 'Connect by USB',
    usbNeeds: 'USB needs the USB build of the companion firmware.',
    neither:
      'This browser cannot reach Bluetooth or USB. Use Chrome or Edge on a computer, or Chrome on Android.',
    noBluetooth: 'This browser cannot reach Bluetooth.',
    noUsb: 'This browser cannot reach USB ports.',
    connecting: 'Connecting to your companion…',
    pin: 'Bluetooth may ask for the PIN your phone used.',
    testedVersions: 'Tested versions',
    connectProblems: {
      none: 'No radio was chosen. Turn the companion on, close the MeshCore app, and choose it in the list.',
      failed:
        'The companion did not connect. Disconnect it from the MeshCore app or the phone, restart it, and try again.',
      slow: 'The companion did not answer in 20 s. Restart it, bring it closer, and try again.',
    },
    oldCompanion: (version: string) =>
      `The companion has ${version}. Older than 1.15 it may not carry what the page sends: update it first.`,
    connected: (name: string) => `${name} connected`,
    companion: 'Companion',
    battery: (volts: string, percent: number) => `${volts} V · ${String(percent)} %`,
    lowBattery: 'The companion’s battery is low: it may switch off while the page is sending.',
    messages: (count: number) =>
      count === 1
        ? '1 message for you arrived during this session'
        : `${String(count)} messages for you arrived during this session`,
    channel: (index: number) => `Channel ${String(index)}`,
    messagesAbout:
      'The page fetched them from the companion, so the MeshCore app will not see them.',
    pick: 'Which repeater?',
    filter: 'Filter by name or ID',
    heard: (count: number) =>
      count === 1
        ? 'Your companion has heard 1 repeater.'
        : `Your companion has heard ${String(count)} repeaters.`,
    none: 'Your companion knows no repeater yet. It learns one from its adverts: wait for one, or have the repeater send one, then read the list again.',
    noneFiltered: 'No repeater has that name or ID.',
    readAgain: 'Read the list again',
    contactsUnanswered: 'The companion did not give its list. Read it again.',
    ago: (seconds: number) => {
      const minutes = Math.round(seconds / 60);
      if (minutes < 1) return 'heard just now';
      if (minutes < 60) return `heard ${String(minutes)} min ago`;
      const hours = Math.round(minutes / 60);
      if (hours < 48) return `heard ${String(hours)} h ago`;
      return `heard ${String(Math.round(hours / 24))} days ago`;
    },
    shares: 'shares its position',
    sharesNot: 'no position',
    path: {
      unknown: 'no known path',
      direct: 'in direct range',
      via: (hops: string[]) =>
        hops.length === 1
          ? `via ${hops[0] ?? ''}`
          : `via ${String(hops.length)} repeaters: ${hops.join(' → ')}`,
      unknownHop: (hash: string) => `unknown ${hash}`,
      either: (names: string[]) => names.join(' or '),
    },
    password: 'Admin password',
    passwordAbout:
      'Blank works if this companion has logged in as admin before. Never set one? Try password.',
    remember: 'Remember it for this repeater, in this browser.',
    flood: 'Forget the path (flood the login)',
    floods:
      'The login goes as a flood, through every repeater that hears it, until one route answers.',
    logIn: 'Log in and read its settings',
    loggingIn: 'Logging in…',
    disconnect: 'Disconnect',
    guest: 'Logged in as guest',
    guestAbout:
      'That password is the guest password. A guest can read, but the repeater drops a guest’s commands without a word. Use the admin password.',
    unanswered: (name: string) => `${name} did not answer the login`,
    unansweredAbout:
      'A repeater does not answer a login it refuses, so from here the causes look the same. Nothing was changed on it.',
    causes: [
      'a wrong password;',
      'the repeater out of reach, or the path to it broken: try again, or flood the login;',
      'a clock behind on the repeater, which then refuses logins that look old.',
    ],
    backToList: 'Back to the list',
    anotherPassword: 'Try another password',
    tryAgain: 'Try again',
    reading: 'Reading its settings',
    stop: 'Stop',
    question: (command: string) => `${command} was not answered.`,
    askAgain: 'Ask again',
    leaveUnknown: (seconds: number) => `Leave it unknown (${String(seconds)} s)`,
    giveUp: 'Give up',
    refused: (version: string) =>
      `It has ${version}. MeshNO updates MeshCore 1.15 or newer over the mesh. Nothing was changed.`,
    silent: (command: string) =>
      `The repeater stopped answering, at ${command}. Nothing was changed.`,
    lost: 'The companion was lost. Whatever ran has stopped; what was answered is in the history.',
    connectAgain: 'Connect again',
    history: 'History',
    unansweredReply: 'no answer',
    sentState: 'sent, not waited for',
    waiting: 'waiting…',
    snr: (db: number) => `SNR ${db.toFixed(1)} dB`,
    took: (ms: number) => `${(ms / 1000).toFixed(1)} s`,
    /** A reading of the neighbours, in one line (TIME-56). */
    pageAsked: (page: number, sendings: number) =>
      `page ${String(page)}, asked ${String(sendings)}×`,
    held: (count: number) => `${String(count)} held`,
    byFlood: 'by flood',
    leave: 'A companion is connected. Leave, and let it go?',
    place: {
      advert: 'from its advert',
      chosen: 'where you put it',
    },
    where: 'Where does it stand?',
    whereAbout: 'It gives no position. Find where it stands, for its regions and settings.',
    moving: 'Where does it stand now?',
    movingAbout: 'Its regions, name and settings follow the new place.',
    firmware: (version: string) => `MeshCore ${version}`,
    uptime: (seconds: number) => {
      const hours = Math.floor(seconds / 3600);
      return hours < 48
        ? `uptime ${String(hours)} h`
        : `uptime ${String(Math.floor(hours / 24))} days`;
    },
    tableUnread: 'Its regions were not read, so no region line will be sent.',
  },
  companion: {
    title: 'Using MeshCore here?',
    about:
      'A companion is the radio you carry and talk through with the MeshCore app. Find where you are for the channels around you.',
    picking: 'Press the map where you are.',
  },
  channels: {
    title: (place: string) => `Channels for ${place}`,
    about:
      'Click a code and scan it with the MeshCore app, or, on a phone with the app, open the channel in it directly. They are public: anyone who knows the name can read them.',
    radio: (name: string, frequency: number, bandwidth: number, spreadingFactor: number) =>
      `Set the companion to the radio settings ${name}: ${String(frequency)} MHz, ${String(bandwidth)} kHz, SF ${String(spreadingFactor)}.`,
    first: 'View this first',
    firstAbout: 'before setting up companion regions',
    withoutRegions: 'Use without regions',
    gotIt: 'Got it',
    // `View this first` (CHAN-48, UI-64). A region, in mono, goes where a list has a gap.
    explain: {
      title: 'Before setting up companion regions',
      about:
        'They work only where the repeaters around you carry them. Five steps; it takes a minute.',
      pause: 'Pause',
      play: 'Play',
      next: 'Next step',
      radio: ['Set the radio', (name: string) => `The repeaters here use ${name}.`] as const,
      radioSays: ({
        frequency,
        bandwidth,
        spreadingFactor,
        codingRate,
      }: {
        frequency: number;
        bandwidth: number;
        spreadingFactor: number;
        codingRate: number;
      }) =>
        `Settings › Radio Settings: Frequency ${String(frequency)} MHz, Bandwidth ${String(bandwidth)} kHz, Spreading Factor ${String(spreadingFactor)}, Coding Rate ${String(codingRate)}, then ✓. Set otherwise, the companion hears none of the repeaters here.`,
      check: ['Check for regions', 'With Discover Regions in the MeshCore app.'],
      make: ['Make', 'the default region'],
      makeAbout: ['Only if', 'is found. Otherwise stop here.'],
      leave: ['Leave the default region empty', 'Here a companion sends without one.'],
      add: ['Add the channels', 'Scan a code, or Open in app.'],
      back: [
        'Issues? Go back a step at a time',
        'Clear the default region, then the channel’s scope.',
      ],
      checkSays: [
        'The repeaters near you answer with the regions they carry. Look for',
        'and press Add. It may take a couple of tries; if none are found, there are likely no repeaters with regions in reach.',
      ],
      checkNone:
        'The repeaters near you answer with the regions they carry. It may take a couple of tries; if none are found, there are likely no repeaters with regions in reach.',
      makeSays: [
        'Settings › Default Region Scope ›',
        '. What you send without a channel’s own region then carries',
        '. It needs companion firmware 1.15 or newer.',
      ],
      leaveSays: 'Leave Default Region Scope empty: here no region is the default.',
      addSays: (title: string) => [
        'Each code carries its channel’s region:',
        'carries',
        `, so it reaches ${title}.`,
      ],
      backSays:
        'A message with a region is passed on only by repeaters that carry it. Messages not arriving? First clear Default Region Scope. Still not: the channel’s Set Region Scope › ⋮ › Clear Scope.',
      askHelp: (country: string) => `Still stuck? Ask the community in ${country}:`,
      notFound: [
        'Did step 2 not find',
        ', after a couple of tries? Then use the channels without regions.',
      ],
      noneFound:
        'Did step 2 find nothing, after a couple of tries? Then use the channels without regions.',
      phone: 'The MeshCore app, as this step shows it',
    },
    // The MeshCore app's own words, as its screens show them (UI-64): not translated.
    app: {
      meshcore: 'MeshCore',
      searchChannels: (n: number) => `Search ${String(n)} Channels`,
      public: 'Public',
      noneReceived: 'No messages received',
      tabs: ['Chats', 'Contacts', 'Channels', 'Map'],
      homeMenu: [
        'Disconnect',
        'Add Contact',
        'Add Channel',
        'Discover Contacts',
        'My Contact Code',
        'Internet Map',
        'Tools',
        'About MeshCore',
      ],
      tools: 'Tools',
      toolList: [
        ['Trace Path · Manual', 'Trace a path by entering it, or selecting repeaters from a list.'],
        ['Trace Path · Using Map', 'Trace a path by selecting repeaters on a map.'],
        ['Antenna Coverage', 'Check coverage on a map.'],
        ['Line of Sight', 'Check line of sight on a map.'],
        ['Rx Log', 'Watch live log of received packets.'],
        ['Discover Nearby Nodes', 'Scan the network for nearby nodes.'],
        ['Discover Regions', 'Scan the network for nearby regions.'],
        ['Noise Floor', 'Watch noise floor in realtime.'],
      ],
      discover: 'Discover Regions',
      none: 'No Regions Discovered',
      noneAbout: 'Press button to request region list from zero-hop repeaters.',
      discovering: 'Discovering Regions',
      discoveringAbout: 'Regions will appear as they’re discovered. This may take a while…',
      discovered: (n: number) => `${String(n)} regions discovered`,
      add: 'Add',
      settings: 'Settings',
      publicInfo: 'Public Info',
      myName: 'Name',
      publicKey: 'Public Key',
      position: 'Latitude · Longitude',
      radio: 'Radio Settings',
      preset: 'Choose Preset',
      selected: 'Selected Preset',
      coding: 'Coding Rate',
      frequency: 'Frequency (MHz)',
      bandwidth: 'Bandwidth',
      spreading: 'Spreading Factor',
      power: 'Transmit Power (dBm)',
      network: 'Network Settings',
      pathHash: 'Default Path Hash Size',
      // A path holds 64 bytes (`MeshCore.h:22`), of hashes of mode + 1 bytes (`MyMesh.cpp:493`).
      hashSize: (bytes: number) =>
        `${String(bytes)}-byte (max ${String(Math.floor(64 / bytes))} hops)`,
      other: 'Other Settings',
      identity: 'Manage Identity Key',
      scope: 'Default Region Scope',
      select: 'Select Region',
      forward: 'Only repeaters allowing region will forward.',
      search: 'Search',
      selectMenu: ['Clear Scope', 'Discover Regions'],
      addChannel: 'Add Channel',
      addAbout:
        'Channels allow for secure, mesh wide, group conversations. They are secured with a secret encryption key. You must know the key to send and receive messages in a channel.',
      addList: [
        ['Create a Private Channel', 'Secured with a secret key.'],
        ['Join a Private Channel', 'Manually enter a secret key.'],
        ['Join the Public Channel', 'Anyone can join this channel.'],
        ['Join a Hashtag Channel', 'Anyone can join hashtag channels.'],
        ['Scan QR Code', ''],
      ],
      create: 'Create Channel',
      existing: 'Add an Existing Channel',
      existingAbout: 'Please enter existing channel details.',
      name: 'Channel Name',
      key: 'Secret Key (hex)',
      regionScope: 'Region Scope',
      region: (name: string) => `Region: ${name}`,
      noMessages: 'No Messages',
      sayHello: 'Be the first to say hello!',
      send: 'Send a message…',
      success: 'Success',
      added: 'Channel has been added!',
      regionAdded: 'Region has been added!',
      channelMenu: ['Search', 'Share', 'Notifications', 'Set Region Scope', 'Channel Settings'],
      allMessages: 'All Messages',
    },
    scope: 'Region scope',
    skip: 'Skip',
    include: 'Include',
    scopeAbout:
      'Each channel carries its own region tag, so only repeaters that carry that region pass its messages on.',
    scopeSkip: 'Skip if messages stop getting through.',
    scopeSame:
      'Either way it is the same channel, so others keep theirs; switching later means adding it again with the other choice.',
    allOf: (name: string) => `All of ${name}`,
    youAreIn: 'you are in it',
    near: (distance: number) => `neighbour, ${String(Math.max(1, Math.round(distance)))} km away`,
    across: 'across the border',
    noRegion: 'no region',
    map: 'Map',
    open: 'Open in app',
    code: (name: string) => `QR code of #${name}`,
    mapOf: (name: string) => `Map of #${name}`,
    openIn: (name: string) => `Open #${name} in app`,
    noApp: 'If the app does not open, scan the code.',
    stay: 'Channels you add stay in the app when you move. One scoped to where you are must be added again from here to follow you.',
    again: 'Search again',
    pick: 'Pick on the map',
    scoped: (region: string) => `scoped to ${region}`,
    unscoped: 'without a region',
    skipScope: 'Skip scope',
    includeScope: 'Include scope',
    secret: 'Secret',
    close: 'Close',
    reaches: (place: string, region: string) =>
      `Meant to reach ${place}: it travels only through repeaters that carry ${region}.`,
    reachesAll: 'Without a region it travels through every repeater, as far as its hops reach.',
    likely: 'Likely to work',
    likelyIn: (place: string) => `in ${place}.`,
  },
};

export type Texts = typeof en;
