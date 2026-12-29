// The plan in the address, after `#` (chapter 05): written as it changes, and read when a link is
// opened. Loaded after the first paint; the link it was opened with is read once it has loaded.
import {
  fromEarlier,
  isEarlier,
  readEarlier,
  withoutSecrets,
  type Dropped,
  type Note,
} from '../domain/earlier';
import { LINK_STEPS, readLink, writeLink, type Link, type Refusal } from '../domain/link';
import { locate, wrongLimits } from '../domain/regions';
import { loader, plan, type Step } from './plan.svelte';

/** What is said of a link opened, in a box at the top until it is closed (UI-26). */
export type Notice =
  | Refusal
  | { kind: 'preview' }
  | { kind: 'outside' }
  | { kind: 'failed' }
  | { kind: 'converted'; dropped: Dropped[]; notes: Note[]; hadSecrets: boolean };

class Address {
  notice = $state.raw<Notice | null>(null);
  /** A link being opened: until then the address is not written over (LINK-26). */
  opening = $state<string | null>(null);
  /** What was dropped from it before, kept for another try (LINK-30). */
  #secrets: Dropped[] = [];
  /** The last link opened: one opened since wins. */
  #opens = 0;
  #written: string | null = null;

  /** The present plan, as the address holds it (LINK-11, LINK-13, LINK-14). */
  readonly text = $derived.by(() => {
    // A country's page is linked without the plan under it (LINK-10).
    if (plan.step === 'start' || plan.page === 'countries') return '';
    if (plan.task === 'existing') return writeLink(linkOf({ task: 'update' }));
    return writeLink(
      linkOf({
        task: plan.task,
        step: LINK_STEPS.find((step) => step === plan.step) ?? null,
        at: plan.place,
        name: plan.typed,
        changed: plan.changed,
        regions: plan.custom,
        limits: plan.limits,
        channelRegions: plan.channelRegions,
      }),
    );
  });

  /** Replaced, so that changes leave no trail in the history (LINK-11). */
  write(text: string): void {
    if (this.opening !== null) return;
    const url = text === '' ? location.pathname + location.search : `#${text}`;
    history.replaceState(history.state, '', url);
    this.#written = location.hash.slice(1);
  }

  /** Back to an entry: it gets the present plan (UI-21). */
  rewrite(): void {
    this.write(this.text);
  }

  /** Whether the address is one the page did not write: a link opened (LINK-16). */
  isNew(): boolean {
    return location.hash.slice(1) !== (this.#written ?? '');
  }

  /**
   * Opened: passwords dropped first (LINK-30), then, if leaving is confirmed (LINK-16), read whole
   * or refused whole (LINK-03), with its country loaded to check its place and limits (LINK-01).
   */
  async open(raw: string, kept: Dropped[] = []): Promise<void> {
    if (raw === '') return;
    const mine = ++this.#opens;
    const earlier = isEarlier(raw);
    const { text, dropped } = earlier ? withoutSecrets(raw) : { text: raw, dropped: [] };
    const secrets = [...new Set([...kept, ...dropped])];
    if (dropped.length > 0) history.replaceState(history.state, '', `#${text}`);
    if (!plan.mayLeave('start')) {
      this.rewrite();
      return;
    }
    this.opening = text;
    this.#secrets = secrets;
    this.notice = null;
    let notice: Notice | null;
    try {
      const opened = earlier
        ? await this.#fromEarlier(text, secrets)
        : { checked: await this.#checked(readLink(text)), notice: null };
      if (mine !== this.#opens) return;
      notice = opened.notice;
      if ('task' in opened.checked) await this.#apply(opened.checked);
      else notice = opened.checked;
    } catch {
      // Neither opened nor refused: the link stays in the address, to try again (LINK-26).
      if (mine === this.#opens) this.notice = { kind: 'failed' };
      return;
    }
    if (mine !== this.#opens) return;
    this.notice = notice;
    this.opening = null;
    // Refused, a plan open stays, else the start, and its address is put back (LINK-03).
    this.rewrite();
  }

  async retry(): Promise<void> {
    const text = this.opening;
    this.opening = null;
    if (text !== null) await this.open(text, this.#secrets);
  }

  close(): void {
    this.notice = null;
    if (this.opening === null) return;
    this.opening = null;
    this.rewrite();
  }

  async #fromEarlier(
    text: string,
    secrets: Dropped[],
  ): Promise<{ checked: Link | Notice; notice: Notice | null }> {
    const read = readEarlier(text);
    if (read.kind !== 'earlier') return { checked: read, notice: null };
    const { at, border } = read.earlier;
    const site = at ? await loader.siteFor(at, { border }) : emptySite();
    const made = fromEarlier(read.earlier, site);
    if (!made) return { checked: { kind: 'outside' }, notice: null };
    const notice: Notice = {
      kind: 'converted',
      dropped: [...secrets, ...made.dropped],
      notes: made.notes,
      hadSecrets: secrets.length > 0,
    };
    return { checked: await this.#checked(made.link), notice };
  }

  /** Its place in a country, and its limits those of the place (LINK-01, ZONE-05, ZONE-51). */
  async #checked(read: Link | Refusal): Promise<Link | Notice> {
    if (!('task' in read) || !read.at) return read;
    const site = await loader.siteFor(read.at, read.limits);
    if (!locate(read.at, site)) return { kind: 'outside' };
    const [wrong] = wrongLimits(read.at, site, read.limits);
    return wrong === undefined ? read : { kind: 'wrong', key: `limit.${wrong}` };
  }

  /** The plan it holds, at its step or the first screen of its task (UI-25); it sends nothing (LINK-15). */
  async #apply(link: Link): Promise<void> {
    plan.clear();
    plan.task = link.task === 'update' ? 'existing' : link.task;
    plan.limits = link.limits;
    plan.changed = link.changed;
    plan.typed = link.name;
    plan.custom = link.regions;
    plan.channelRegions = link.channelRegions;
    if (link.at && !(await plan.put(link.at))) throw new Error('not loaded');
    const step: Step = link.at
      ? (link.step ?? plan.firstStep)
      : plan.task === 'existing'
        ? 'connect'
        : 'find';
    // Opened at its task, not behind a page (UI-23), but for a link to a country's (UI-92).
    const { searchParams } = new URL(location.href);
    const isCountry =
      plan.page === 'countries' && (searchParams.has('country') || searchParams.has('tab'));
    if (isCountry) {
      history.replaceState({ step, page: plan.page }, '');
    } else {
      plan.page = null;
      // Rewritten only where there was a page: `?lab` stays as it is written.
      history.replaceState({ step }, '', searchParams.has('p') ? plan.urlOf(null) : location.href);
    }
    plan.show(step);
  }
}

const linkOf = (link: Partial<Link> & Pick<Link, 'task'>): Link => ({
  step: null,
  at: null,
  name: null,
  changed: {},
  regions: [],
  limits: {},
  channelRegions: true,
  ...link,
});

const emptySite = (): Parameters<typeof fromEarlier>[1] => ({
  countries: [],
  airports: [],
  defaults: loader.defaults,
});

export const address = new Address();
