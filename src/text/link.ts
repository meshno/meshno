// What the page says of links (chapter 05, UI-26). They load after the first paint (README, "Budgets").
import type { Dropped, Note } from '../domain/earlier';

export const linkTexts = {
  /** On the place screen (LINK-12). */
  holds: 'The address of this page holds the place. Sharing the link shares where it stands.',
  refused: (key: string | null) =>
    key === null
      ? 'This link could not be read, so nothing of it was used.'
      : `This link could not be read: its ${key} is not right, so nothing of it was used.`,
  newer: 'This link is from a newer version of MeshNO. Reload the page to open it.',
  preview: 'This link is from a preview of MeshNO, whose links cannot be opened here.',
  failed: 'What is needed to open this link did not come.',
  retry: 'Try again',
  converted: 'This link was made by the earlier MeshNO, and has been made into a new one.',
  dropped: (what: string) => `Left out: ${what}.`,
  droppedNames: {
    password: 'passwords',
    ownerInfo: 'owner info',
    postcode: 'the postcode',
    companionPlace: 'the companion’s second place',
    firmware: 'the firmware',
    timing: 'the timing',
    step: 'the step',
    wholeMunicipality: 'the whole municipality as city area',
    repeaterSettings: 'a repeater’s settings',
    channelRegions: 'channels without regions',
    limits: 'limits of levels that are not here',
    defaultRegion: 'the default region, whose level is not here',
  } satisfies Record<Dropped, string>,
  /** LINK-30. */
  stillHolds: 'The link itself still holds them: share it with no one.',
  notes: {
    position:
      'The earlier MeshNO left the position as it was. Now it is not shared, and set to 0, 0.',
    defaultRegion: 'The earlier MeshNO left the default region as it was. Now it is none.',
    nameMayDiffer: 'The name was the earlier MeshNO’s suggestion, and may differ now.',
  } satisfies Record<Note, string>,
  close: 'Close',
};
