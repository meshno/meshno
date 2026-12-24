// The texts of a running repeater after it is read: the review, sending, the restart, done and the
// console. They load with those screens, not with the first paint (README, "Budgets").
import { en } from './en';

export const existing = {
  ...en.existing,
  leaveRun: 'The repeater is being changed. Leave, and stop sending to it?',
  tabs: { guided: 'Guided', regions: 'Regions', console: 'Console' },
  move: 'Update repeater location',
  toGuided: 'Review and send in Guided',
  changes: (count: number) => `${String(count)} ${count === 1 ? 'change' : 'changes'}`,
  tickedToSend: (count: number) => `${String(count)} ticked to send`,
  rows: {
    timing: 'Timing',
    regions: 'Regions',
    defaultRegion: 'Default region',
    unscoped: 'Untagged messages',
    routing: 'Routing',
    adverts: 'Adverts',
    radio: 'Radio',
    position: 'Position',
    name: 'Name',
    ownerInfo: 'Owner info',
    adminPassword: 'Admin password',
    power: 'Transmit power',
    dutyCycle: 'Duty cycle',
    powerSaving: 'Power saving',
    hopLimits: 'Hop limits',
    receiver: 'Receiver',
  },
  notRead: 'not read',
  edit: 'Edit',
  read: 'Read',
  readingRow: 'Reading…',
  close: 'Done',
  useIt: 'Use it',
  alreadyRight: 'Already right',
  toSend: 'Commands to send',
  restarts: 'restarts it',
  blocked: {
    settings: 'Another value is not valid; fix it first.',
    unread: 'Not read, so nothing is compared or sent.',
    channel:
      'Its frequency, bandwidth or spreading factor are not its country’s. Change the radio over USB.',
    version: 'Came with MeshCore 1.16.',
    name: 'The name is not valid; see below.',
    ownerInfo: 'Owner info is at most 119 bytes, without control characters.',
    adminPassword: 'A password is 1 to 15 bytes, without spaces at the ends.',
    regions: 'Too many regions, or a name added by hand is not valid.',
    regionsFirst: 'Waits for the regions: tick them first.',
    line: 'A line is longer than the mesh carries.',
    timing: 'Each delay is a number: at most 2, 2 and 20.',
  },
  timing: {
    choice: 'Timing',
    auto: 'Automatic',
    hand: 'By hand',
    autoAbout:
      'Counts the neighbours it hears and takes the delays for that many, then sends them with the rest.',
    tuned: 'tuned from its neighbours',
    tunedNow: 'tuned just now',
    asks: 'Ask its neighbours first',
    asksAlways:
      'It has been up under 24 hours, or that is not known, so it asks its neighbours first (about a minute): its table cannot be trusted yet.',
    asksAbout: (hours: number) =>
      `By ${String(hours)} hours up, it has heard every neighbour that adverts. Asking takes about a minute.`,
    delays: { tx: 'txdelay', direct: 'direct.txdelay', rx: 'rxdelay' },
    collide: 'Below the first row of its table, neighbours collide more often.',
    shown: (tx: string, direct: string, rx: string) => `${tx} · ${direct} · ${rx}`,
  },
  nameNote: 'Renaming changes how others find it. Tick it only for your own repeater.',
  unscopedNote: (hops: string) =>
    `Along a known path this does not touch you. A login by flood stops past ${hops}.`,
  powerNote: (limit: string) =>
    `This is the radio chip’s power; an amplifier adds to it. The country’s limit is ${limit}.`,
  lowerNote: 'Lower, it may no longer be heard, and may have to be fetched.',
  boardUnread: 'The board was not read, so power can only be lowered.',
  regionsMissing: (count: number) =>
    count === 1
      ? 'The region for this spot is missing.'
      : `All ${String(count)} regions for this spot are missing.`,
  regionsNow: (count: number) =>
    count === 0 ? 'none' : `${String(count)} ${count === 1 ? 'region' : 'regions'}`,
  regionsBecome: (spot: number, kept: number) =>
    kept === 0
      ? `${String(spot)} ${spot === 1 ? 'region' : 'regions'} for this spot`
      : `${String(spot + kept)} regions: ${String(spot)} for this spot, ${String(kept)} kept`,
  kept: 'kept',
  unset: 'not set',
  ownerUnset:
    'Not set: others who hear it have no way to reach you. Edit to add a contact, its antenna and power, and what powers it.',
  noneValue: 'none',
  noLimit: 'no limit',
  upTo: (hops: string) => `up to ${hops} repeaters`,
  fromGps: 'from GPS',
  notShared: 'not shared',
  off: 'off',
  send: (count: number) => `Send ${String(count)} ${count === 1 ? 'change' : 'changes'}`,
  tuneAndSend: (count: number) =>
    `Tune and send ${String(count)} ${count === 1 ? 'change' : 'changes'}`,
  tuning: {
    title: 'Tuning its timing',
    nothingSent: 'Nothing sent yet',
    round: (round: number, left: number | null, found: number) =>
      `Round ${String(round)} of up to 4${left === null ? ' · reading' : ` · ${String(left)} s of silence left`} · ${String(found)} found`,
    reading: (found: number) => `Reading its neighbours · ${String(found)} found`,
    stopAsking: 'Stop asking',
    backToReview: 'Back to the review',
    right: 'Its timing was right already: nothing was sent for it.',
    /** Done, where tuning failed (TIME-63): the timing is left out. */
    notTuned: (why: string) => `Its timing was not tuned: ${why}. It can be tuned later.`,
    failed: {
      discover: 'it did not answer `discover.neighbors`',
      reading: 'its neighbours could not be read',
    },
  },
  andRestart: (text: string) => `${text} and restart`,
  nothing: 'Nothing to send',
  sending: 'Sending over the mesh',
  sendingAbout:
    'One line at a time: the next goes out only when the last has been answered. Keep this page open and the companion connected.',
  progress: (done: number, all: number) => `${String(done)} of ${String(all)} answered`,
  restarting: 'Waiting for it to restart…',
  restartingAbout: 'It is logged in to again after 20 s, up to six times, 10 s apart.',
  stoppedAt: {
    refused: (line: string) => `It refused ${line}.`,
    silent: (line: string) => `It stopped answering at ${line}.`,
    stopped: (line: string) => `Stopped before ${line}.`,
    lost: (line: string) => `The companion was lost before ${line}.`,
  },
  setSoFar: 'What was answered is set.',
  regionsMayGo:
    'Changes to its regions may be lost at its next restart, as `region save` was not answered.',
  readIntoReview: 'Read it again and review',
  goOn: 'Continue from here',
  notBack: 'It has not come back',
  notBackAbout: 'A first start can take minutes. `reboot` is not sent again.',
  waitAgain: 'Wait again',
  noted: 'Noted or unexpected',
  /** Next to a bar: how far it is, what is asked now, and the time (MESH-69, MESH-114). */
  stats: {
    of: (done: number, all: number) => `${String(done)} of ${String(all)}`,
    ofAbout: (done: number, all: number) => `${String(done)} of about ${String(all)}`,
    elapsed: (seconds: number) => `${String(seconds)} s`,
    left: (seconds: number) => `about ${String(seconds)} s left`,
    said: (done: number, all: number) => `${String(done)} of ${String(all)} answered`,
  },
  someFailed:
    'Not every line got the answer it should. What is left is ticked below, to try again.',
  tryAgain: (count: number) => `Try again (${String(count)})`,
  failedWhy: {
    refused: (reply: string) => `refused: ${reply}`,
    silent: 'no answer',
    odd: (reply: string) => `answered unexpectedly: ${reply}`,
    notSent: 'not sent',
  },
  allAnswered: 'Every line got the answer it should.',
  regionsMatch: 'The regions it holds, read again after saving, match the plan.',
  regionsMissingAfter: (names: string) =>
    `After saving, these regions are missing or deny floods: ${names}.`,
  regionsLeft: (names: string) =>
    `After saving, these are still there, though they were to go: ${names}. See Regions.`,
  clockProblem: (reply: string) => `Setting its clock answered: ${reply}`,
  radioNow: (radio: string) => `Its radio now: ${radio}`,
  newName: 'Your companion learns the new name from the repeater’s next advert.',
  advert: 'Send an advert',
  advertAgain: 'Send another',
  advertWhy: 'Other radios learn of the change from its next advert, in a few hours. Send one now:',
  advertAbout: 'An advert is a flood: every repeater that hears it passes it on.',
  adverts: {
    sending: 'Sent; looking at your contacts for 20 s…',
    there: (name: string) =>
      `Sent (OK - Advert sent). Your companion heard it and now lists it as ${name}.`,
    notThere: 'Not in your contacts yet after 20 s. It may still come.',
    unanswered: 'The advert was not answered.',
  },
  another: 'Update another repeater',
  /** Under a reply of the console that is known: what it says, in words (UI-80). */
  means: {
    radio: (mhz: string, khz: string, sf: string, cr: string) =>
      `${mhz} MHz · ${khz} kHz · SF${sf} · coding rate ${cr}`,
    noRegions: 'no regions yet; untagged floods allowed',
  },
  console: {
    label: 'Command',
    bytes: (count: number) => `${String(count)} of 160 bytes`,
    send: 'Send',
    quick: 'Quick reads',
    busy: 'The page is sending to it; the console waits.',
    once: 'Sent as typed, once, without asking again. It does not change the review.',
    refused: {
      long: 'More than 160 bytes.',
      control: 'It has a character that cannot be seen.',
      usb: 'This works only over USB.',
    },
    asked: {
      radio: 'This changes its radio. On the wrong channel it is cut off from the mesh.',
      tempradio: 'This changes its radio until it restarts. It may be cut off until then.',
      off: 'This switches it off. Someone has to go to it to switch it on.',
      repeat: 'This stops it passing messages on.',
      reboot: 'This restarts it. It is gone for a while.',
      clkreboot: 'This resets its clock and restarts it.',
      ota: 'This starts a firmware update over Wi-Fi or Bluetooth.',
      key: 'This changes its private key: it becomes another node to everyone.',
      password: 'This changes its admin password.',
      tx: 'Too much power can damage an amplified board; too little can lose the repeater.',
    },
    sendIt: 'Send it',
    cancel: 'Cancel',
  },
  /** Each value as a row shows it, by the command that reads it. */
  values: {
    'get radio': (v: string) => {
      const [f = '', bw = '', sf = '', cr = ''] = v.split(',');
      return `${String(Number(f))} MHz · ${String(Number(bw))} kHz · SF${sf} · CR${cr}`;
    },
    'get path.hash.mode': (v: string) => `path ${String(Number(v) + 1)}-byte`,
    'get loop.detect': (v: string) => `loop ${v}`,
    'get multi.acks': (v: string) => `double acks ${v === '1' ? 'on' : 'off'}`,
    'get flood.max.unscoped': (v: string) => (v === '64' ? 'no limit' : `up to ${v} repeaters`),
    'get advert.interval': (v: string) => (v === '0' ? 'off' : `every ${v} min`),
    'get flood.advert.interval': (v: string) => (v === '0' ? 'flood off' : `flood ${v} h`),
    'get lat': (v: string) => `${v}°`,
    'get lon': (v: string) => `${v}°`,
    'get owner.info': (v: string) => (v === '' ? 'not set' : v),
    'get tx': (v: string) => `${v} dBm`,
    board: (v: string) => v,
    'get dutycycle': (v: string) => `${v} %`,
    powersaving: (v: string) => v,
    'get flood.max': (v: string) => (v === '64' ? 'floods no limit' : `floods up to ${v} hops`),
    'get flood.max.advert': (v: string) =>
      v === '0'
        ? 'adverts not passed on'
        : v === '64'
          ? 'adverts no limit'
          : `adverts up to ${v} hops`,
    'get agc.reset.interval': (v: string) => (v === '0' ? 'gain reset off' : `gain reset ${v} s`),
    'get radio.rxgain': (v: string) => `boosted ${v}`,
    'get radio.fem.rxgain': (v: string) => `front end ${v}`,
  } as Record<string, (value: string) => string>,
  /** A part of a row not read. */
  unreadPart: {
    'get loop.detect': 'loop not read',
    'get multi.acks': 'double acks not read',
    'get flood.max': 'floods not read',
    'get flood.max.advert': 'adverts not read',
    'get agc.reset.interval': 'gain reset not read',
    'get radio.rxgain': 'boosted not read',
    'get radio.fem.rxgain': 'front end not read',
    board: 'board not read',
  } as Record<string, string>,
};
