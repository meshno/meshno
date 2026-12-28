// Sending to a node over USB (chapter 06). They load with the screens, not the first paint
// (README, "Budgets").
import type { Refusal } from '../domain/commands';
import type { Release } from '../domain/firmware';

export const sendTexts = {
  title: 'Send to the node',
  firmware: (version: string) => `Firmware: ${version}`,
  firmwareLater: 'Firmware: read from the node when you connect',
  lines: (count: number) => `${String(count)} commands`,
  /** Before the first line of each part of the block: shown, never sent or copied (CMD-03). */
  comments: {
    radio: (name: string) => `# radio: ${name}, the country’s own`,
    radioChanged: '# radio: the country’s, with what you changed in Advanced settings',
    rxgain:
      '# the receiver’s amplifier: a board that cannot switch it answers unsupported, and nothing is lost',
    timing: '# timing: the start. Tune it once the repeater stands where it will stay',
    passing: '# how it passes messages on, and how often it adverts',
    name: '# its name, and where it stands',
    regions: (note: string | null) => (note ? `# regions: ${note}` : '# regions'),
    awake: '# power saving off for now: with it on, the node stops answering after 2 minutes',
    power: '# power saving, then a restart that puts it all to use: paste these two together',
  },
  copyFor: 'Commands for MeshCore',
  releases: ([major, minor]: Release, to: Release | null) =>
    `${String(major)}.${String(minor)} ${to ? `to ${String(to[0])}.${String(to[1])}` : 'or newer'}`,
  copyForAbout:
    'Only for commands you copy: sent by USB, MeshNO reads the version itself. Type ver in the console to see yours. EasySkyMesh 19 is MeshCore 1.19, and 16 to 18 are 1.16 to 1.18.',
  copy: 'Copy all',
  copied: 'Copied',
  copyFailed: 'The browser did not let it copy. Select the lines and copy them.',
  copyHasPasswords: 'Copied lines hold the passwords as they are, not as dots.',
  byHand:
    'To paste them by hand into a serial console, send one line at a time and wait for its reply, but the last two together: with power saving on, the node may sleep before a reboot sent alone. The restart can take half a minute.',
  power:
    'The commands set no transmit power, so pasted by hand the board keeps the power it has. Sent by USB, MeshNO reads the board first and sets the power then, asking you where the board has an amplifier or less power than the setting.',
  timing: 'Timing is the start for any place. Tune it once the repeater stands where it will stay.',
  admin: 'Admin password',
  adminPlaceholder: 'Choose one and write it down',
  adminAbout:
    'Write it down: you need it to change the node later, from the app or over the mesh. At most 15 bytes.',
  noPassword: 'Don’t set a password',
  noPasswordAbout:
    'The node keeps the password it has. A new node has the factory password, which anyone can use.',
  needsPassword: 'Set an admin password at the top, or tick Don’t set a password.',
  noSerial:
    'This browser cannot reach USB ports. Use Chrome or Edge on a computer, or copy the commands.',
  reset: 'If the node was set up before, press its reset button, then connect at once.',
  connect: 'Connect by USB and send',
  advanced: 'Advanced settings',
  refused: 'There are no commands yet:',
  refusedFoot: 'There are no commands yet.',
  refusals: {
    place: 'The place is outside the supported countries.',
    name: 'The name is not complete.',
    ownerInfo: 'The owner info is too long.',
    adminPassword: 'The admin password is longer than 15 bytes, or only spaces.',
    samePassword: 'The admin password and the guest password are the same. Choose another.',
    guestPassword: 'The guest password is longer than 15 bytes, or only spaces.',
    regions: 'The regions are more than a repeater holds, or one is not valid.',
    limits: 'A limit is out of range.',
    line: 'A command is too long.',
  } as Partial<Record<Refusal, string>>,
  refusedSetting: (name: string) => `The setting “${name}” is not valid.`,
  shared: {
    pin: (at: string) => `Its adverts will say that it is at ${at}.`,
    gps: 'Its adverts will say where its GPS has it.',
    no: 'Its adverts will have no position, or 0, 0 from a board without GPS support.',
  },
  leave: 'A node is being set up. Leave, and stop sending to it?',
  port: {
    none: 'No port was chosen. Plug the node in with a data cable, and choose it in the list.',
    failed:
      'The port did not open. Close other programs that use it, such as another tab or a flasher, unplug the node and plug it in again.',
  },
  connecting: 'Connecting…',
  waiting: 'Waiting for the node to start…',
  waited: (seconds: number) => `${String(seconds)} s of at most 150`,
  waitingAbout: 'The first start after flashing can take two minutes.',
  reading: 'Reading the node…',
  stopping: 'Stopping…',
  mayLack: 'The node may have regions that its replies cannot show.',
  cancel: 'Cancel',
  stop: 'Stop',
  questions: 'Before sending',
  powerTitle: 'Transmit power',
  powerAt: (power: number) => `${String(power)} dBm at the radio chip`,
  output: (dBm: string, mW: string) => `about ${dBm} dBm, ${mW} mW at the antenna`,
  /** Below the board's table; within the limit only where its lowest is (FW-05). */
  outputRough: (dBm: string, mW: string) => `roughly ${dBm} dBm, ${mW} mW at the antenna`,
  withinLimit: (dBm: number, mW: string) =>
    `within the country’s limit of ${String(dBm)} dBm, ${mW} mW`,
  outputUnknown: 'The output at the antenna is not known for this board.',
  amplified: (board: string, suggested: number, highest: number) =>
    `${board} has an amplifier. It suggests ${String(suggested)} dBm at the chip; more than ${String(highest)} cannot be chosen.`,
  aboveLimit: (limit: number) =>
    `This is above the country’s ${String(limit)} dBm. Allowed only if cable loss makes up for it.`,
  mayBeAbove: (limit: number) =>
    `This may be above the country’s ${String(limit)} dBm. Allowed only if cable loss makes up for it.`,
  lowerTitle: (board: string, has: number, setting: number) =>
    `${board} has ${String(has)} dBm, less than the setting’s ${String(setting)}.`,
  lowerAbout: 'A board may have an amplifier that is not in MeshNO’s list.',
  keep: (has: number) => `Keep ${String(has)} dBm`,
  take: (setting: number) => `Set ${String(setting)} dBm`,
  removeTitle: 'Regions that no longer fit',
  removeAbout: 'Ticked ones are removed. Unticked ones stay.',
  wider: 'Wider limits would give it.',
  isDefault: 'It is the node’s default region, so it stays.',
  stayingTitle: 'Staying as they are',
  sendWith: 'Send with these',
  progress: (done: number, all: number) => `${String(done)} of ${String(all)} answered`,
  states: {
    waiting: 'waiting',
    answered: 'read',
    done: 'done',
    noted: 'not on this board',
    unexpected: 'unexpected reply',
    refused: 'refused',
    unanswered: 'no answer',
    written: 'sent, restarting',
  },
  refusedTitle: 'Nothing was sent',
  refusedWhy: {
    silent: 'The node did not answer for 150 seconds. Nothing was changed.',
    old: (version: string) =>
      `It runs ${version}, older than MeshCore 1.16.0. Nothing was changed. Update its firmware first.`,
    unknown: (version: string) =>
      `It runs ${version}, a version MeshNO does not know. Nothing was changed.`,
    role: (role: string) =>
      `It is not a repeater: it answers ${role}. Nothing was changed. Install the repeater firmware with the MeshCore flasher.`,
  },
  causes: [
    'It does not run repeater firmware.',
    'It is still starting, or asleep: press its reset button and connect at once. EasySkyMesh 18 or newer may sleep ten seconds after it starts.',
    'Another tab or program uses the port.',
    'It is the wrong port, or a cable that only charges.',
  ],
  tryAgain: 'Try again',
  stoppedTitle: 'Sending stopped',
  stoppedAt: (line: string) => `At: ${line}`,
  stoppedWhy: {
    unanswered: 'The node did not answer.',
    refused: 'The node refused the line.',
    lost: 'The connection was lost.',
    cancelled: 'You stopped it.',
    line: 'A line could not be sent.',
    user: 'You stopped it.',
    tooMany: (count: number, names: string) =>
      `It would hold ${String(count)} regions, more than the 32 it can: ${names}. Untick fewer, or lower the limits.`,
    block: 'The commands could not be made for what was read.',
    load: 'The countries’ data did not come, so the regions could not be checked.',
    error: 'Something went wrong in MeshNO itself. Nothing more was sent.',
  },
  nothingChanged: 'No setting was sent.',
  stoppedAbout: [
    'Lines answered before are stored.',
    'Radio settings take effect at the next restart.',
    'Changes to regions may be lost then, unless region save was answered.',
    'Sending again is safe.',
  ],
  mayBeOff: 'Power saving may be off. Send again, or turn it on with powersaving on.',
  sendAgain: 'Send again',
  copyLog: 'Copy the log',
  logTitle: 'The log',
  chat: (label: string) => `Ask on ${label}`,
  doneTitle: (name: string) => `${name} is set up`,
  restarting: 'It is restarting now.',
  notes: 'Replies to look at:',
  afterRegions: (names: string) =>
    `After saving, these regions are missing or deny floods: ${names}.`,
  afterLeft: (names: string) => `After saving, these regions are still there: ${names}.`,
  unread: 'The regions could not be read again after saving, so they are not checked.',
  checkTitle: 'Check it on the desk',
  checkText: (radio: string) =>
    `Set a companion to ${radio}. The repeater’s advert, with its name, comes within a minute; if not, power it off and on.`,
  installTitle: 'Install it at its final location',
  installText: 'High and free, with the antenna upright.',
  tuneTitle: 'Tune its timing',
  tuneText: (where: string, tab: string, choice: string) =>
    `After a day, when it has heard its neighbours: ${where}, log in, ${tab}, ${choice}. Tuning also sets its clock.`,
  goodToKnow: 'Good to know',
  listens:
    'With power saving on, an ESP32 board listens on USB for two minutes after it starts. Press reset to reach it again.',
  listens18:
    'With power saving on, an ESP32 board listens on USB for two minutes after it starts on MeshCore. On EasySkyMesh 18 or newer it listens for five minutes, or ten seconds if the board has USB of its own. Press reset to reach it again.',
  companion: 'Set up your companion for this area',
  companionAbout: 'The radio paired to your phone, and the local channels.',
  another: 'Set up another repeater',
  anotherAbout: 'Starts again from the map.',
};
