<script lang="ts">
  import { sendTexts } from '../text/send';
  import { existing } from '../text/mesh';
  import { plan, texts } from '../app/plan.svelte';
  import { reviewing } from '../app/review.svelte';
  import { boardOf, isAboveLimit, milliwatts, outputAt } from '../domain/boards';
  import { valueOf, type Row } from '../domain/review';
  import type { Changed, Settings as Values } from '../domain/settings';
  import { delaysOf, highestOf } from '../domain/timing';
  import Choice from './Choice.svelte';
  import Settings from './Settings.svelte';
  import type { Shown } from './rows';

  // A row of the review: a tick, its name, what it has → what it becomes, and Edit or Read; it
  // opens in place (UI-77, MESH-92 to MESH-105).
  interface Props {
    row: Row;
    shown: Shown;
    /** The Regions tab, where the regions are edited (MESH-101). */
    onregions: () => void;
  }
  const { row, shown, onregions }: Props = $props();
  const t = existing;

  /** The settings each row edits. */
  const EDITS: Partial<Record<Row['id'], (keyof Changed & keyof Values)[]>> = {
    defaultRegion: ['defaultRegion'],
    unscoped: ['unscoped', 'unscopedHops'],
    routing: ['pathHashMode', 'loopDetect', 'multiAcks'],
    adverts: ['advertInterval', 'floodAdvertHours'],
    radio: ['codingRate'],
    dutyCycle: ['dutyCycle'],
    powerSaving: ['powerSaving'],
    hopLimits: ['floodMax', 'floodMaxAdvert'],
    receiver: ['agcResetInterval', 'femRxGain', 'rxGain'],
  };

  let isOpen = $state(false);
  /** Owner info read, and empty (UI-77). */
  const isUnset = $derived.by(() => {
    const owner = reviewing.values.get('get owner.info');
    return (
      !!owner?.startsWith('> ') && valueOf(owner).trim() === '' && plan.ownerInfo.trim() === ''
    );
  });
  const id = $derived(`row-${row.id}`);
  const isReading = $derived(reviewing.reading === row.id);
  /** UI-77: `Read` where it was not read and can be; else `Edit`. Timing needs no reading (TIME-14). */
  const needsRead = $derived(
    row.id !== 'timing' && row.toRead.length > 0 && row.reads.every(({ reply }) => reply == null),
  );
  const canEdit = $derived(
    row.id === 'position' ? needsRead : row.id !== 'radio' || row.blocked !== 'channel',
  );

  /** The delays as typed by hand, from what was read or else the first row (TIME-03, TIME-13). */
  let typed = $state<string[]>([]);
  const first = $derived(plan.settings?.timing.value[0] ?? null);
  const hand = $derived(reviewing.timing.mode === 'hand' ? delaysOf(typed) : null);
  /** Below the first row's `txdelay` or `direct.txdelay` (TIME-13). */
  const collides = $derived(
    hand !== null && first !== null && (hand[0] < first[1] || hand[1] < first[2]),
  );

  function chooseTiming(mode: 'auto' | 'hand'): void {
    if (mode === 'auto') {
      reviewing.timing = { mode };
    } else {
      const read = ['get txdelay', 'get direct.txdelay', 'get rxdelay'].map((command) =>
        reviewing.values.get(command),
      );
      typed = read.every((reply) => reply?.startsWith('> '))
        ? read.map((reply) => valueOf(reply ?? ''))
        : (first?.slice(1).map(String) ?? ['', '', '']);
      reviewing.timing = { mode, delays: delaysOf(typed) };
    }
    edited();
  }

  function type(i: number, text: string): void {
    typed = typed.map((one, at) => (at === i ? text : one));
    reviewing.timing = { mode: 'hand', delays: delaysOf(typed) };
    edited();
  }

  const tx = $derived(Number(valueOf(reviewing.values.get('get tx') ?? '')));
  const board = $derived(reviewing.values.get('board'));
  const limit = $derived(plan.location?.country.file.radio.maxErpDbm ?? null);
  /** The amplified board, if it is one in the list (FW-01). */
  const amplified = $derived(board ? boardOf(board.trim()) : null);
  /**
   * MESH-103, MESH-104: without the board read, power can only be lowered; an amplified board goes
   * to its highest, any other to what a setting allows (SET-12).
   */
  const highest = $derived(amplified?.highest ?? (board ? 22 : tx));
  const output = $derived(
    amplified && reviewing.power !== null ? outputAt(amplified, reviewing.power) : null,
  );
  /** USB-29: above the country's limit it is warned against, but allowed. */
  const isAbove = $derived(
    reviewing.power !== null &&
      limit !== null &&
      (amplified ? isAboveLimit(amplified, reviewing.power, limit) : reviewing.power > limit),
  );

  function open(): void {
    if (row.id === 'regions') {
      onregions();
      return;
    }
    if (needsRead) void reviewing.read(row.id, row.toRead);
    isOpen = !isOpen;
  }

  function edited(): void {
    reviewing.edit(row.id);
  }
</script>

<li class="row" class:open={isOpen}>
  <div class="line">
    <input
      type="checkbox"
      aria-labelledby={id}
      checked={row.ticked}
      disabled={!row.differs || row.blocked !== null}
      onchange={({ currentTarget }) => {
        reviewing.tick(row.id, currentTarget.checked);
      }}
    />
    <span class="name" {id}>{t.rows[row.id]}</span>
    <span class="value">
      {shown.now}{#if shown.becomes !== null}<span class="arrow" aria-label="becomes">
          →
        </span><strong>{shown.becomes}</strong>{/if}
      {#if row.restarts}<small> · {t.restarts}</small>{/if}
    </span>
    {#if canEdit}
      <button class="link" aria-expanded={isOpen} disabled={isReading} onclick={open}>
        {isReading ? t.readingRow : needsRead ? t.read : t.edit}
      </button>
    {/if}
  </div>
  {#if row.blocked}<p class="warn">{t.blocked[row.blocked]}</p>{/if}
  {#if reviewing.failureOf(row)}<p class="warn">{reviewing.failureOf(row)}</p>{/if}
  {#if row.id === 'ownerInfo' && isUnset && !isOpen}<p class="note">{t.ownerUnset}</p>{/if}
  {#if isOpen}
    <div class="edit">
      {#if row.toRead.length > 0 && !needsRead}
        <button
          class="link"
          disabled={isReading}
          onclick={() => void reviewing.read(row.id, row.toRead)}
        >
          {t.read}
        </button>
      {/if}
      {#if EDITS[row.id]}
        <Settings only={EDITS[row.id]} onset={edited} />
      {/if}
      {#if row.id === 'timing'}
        <Choice
          label={t.timing.choice}
          value={reviewing.timing.mode}
          options={[
            { value: 'auto', label: t.timing.auto },
            { value: 'hand', label: t.timing.hand },
          ]}
          onchoose={chooseTiming}
        />
        {#if reviewing.timing.mode === 'auto'}
          <p class="muted">{t.timing.autoAbout}</p>
          {#if reviewing.asks.always}
            <p class="muted">{t.timing.asksAlways}</p>
          {:else}
            <label class="tick">
              <input
                type="checkbox"
                checked={reviewing.asks.ticked}
                onchange={({ currentTarget }) => {
                  reviewing.asksTicked = currentTarget.checked;
                }}
              />
              {t.timing.asks}
            </label>
            <p class="muted">
              {t.timing.asksAbout(highestOf(plan.settings?.floodAdvertHours.value ?? 0))}
            </p>
          {/if}
        {:else}
          <div class="delays">
            {#each ['tx', 'direct', 'rx'] as const as name, i (name)}
              <label>
                <code>{t.timing.delays[name]}</code>
                <input
                  inputmode="decimal"
                  autocomplete="off"
                  value={typed[i] ?? ''}
                  oninput={({ currentTarget }) => {
                    type(i, currentTarget.value);
                  }}
                />
              </label>
            {/each}
          </div>
          {#if collides}<p class="warn">{t.timing.collide}</p>{/if}
        {/if}
      {/if}
      {#if row.id === 'unscoped'}<p class="muted">
          {t.unscopedNote(String(plan.settings?.unscopedHops.value ?? ''))}
        </p>{/if}
      {#if row.id === 'name'}
        <label for="part">{texts.naming.label}</label>
        <input
          id="part"
          value={plan.part}
          oninput={({ currentTarget }) => {
            plan.typed = currentTarget.value;
            edited();
          }}
        />
        <p class="muted">{plan.name?.name ?? ''}</p>
        {#each plan.name?.problems ?? [] as problem (problem)}
          <p class="warn">{texts.naming.problems[problem]}</p>
        {/each}
        <p class="muted">{t.nameNote}</p>
      {/if}
      {#if row.id === 'ownerInfo'}
        <input
          aria-label={t.rows.ownerInfo}
          placeholder={texts.naming.ownerExample}
          value={plan.ownerInfo}
          oninput={({ currentTarget }) => {
            plan.ownerInfo = currentTarget.value;
            edited();
          }}
        />
        <p class="muted"><b>{texts.naming.ownerLead}</b> {texts.naming.ownerAbout}</p>
      {/if}
      {#if row.id === 'adminPassword'}
        <input
          aria-label={t.rows.adminPassword}
          type="password"
          autocomplete="new-password"
          value={plan.adminPassword}
          oninput={({ currentTarget }) => {
            plan.adminPassword = currentTarget.value;
            edited();
          }}
        />
      {/if}
      {#if row.id === 'power' && Number.isFinite(tx) && reviewing.power !== null}
        <label for="power">{reviewing.power} dBm</label>
        <input
          id="power"
          type="range"
          min="1"
          max={Math.max(highest, tx)}
          step="1"
          value={reviewing.power}
          oninput={({ currentTarget }) => {
            reviewing.power = Number(currentTarget.value);
            plan.changed = { ...plan.changed, txPower: reviewing.power };
            edited();
          }}
        />
        {#if !board}<p class="muted">{t.boardUnread}</p>{/if}
        {#if amplified}
          <p class="muted">
            {sendTexts.amplified(board ?? '', amplified.suggested, amplified.highest)}
          </p>
          <p>
            {output === null
              ? sendTexts.outputUnknown
              : output.isRough
                ? sendTexts.outputRough(
                    String(output.dBm),
                    String(Math.round(milliwatts(output.dBm))),
                  )
                : sendTexts.output(String(output.dBm), String(Math.round(milliwatts(output.dBm))))}
          </p>
          {#if !isAbove && limit !== null}
            <p class="muted">
              {sendTexts.withinLimit(limit, String(Math.round(milliwatts(limit))))}
            </p>
          {/if}
        {:else if board && reviewing.power > tx}
          <p class="warn">{sendTexts.lowerAbout}</p>
        {/if}
        {#if isAbove && limit !== null}<p class="warn">
            {(output?.isRough ? sendTexts.mayBeAbove : sendTexts.aboveLimit)(limit)}
          </p>{/if}
        <p class="muted">{t.powerNote(limit === null ? '–' : `${String(limit)} dBm`)}</p>
        {#if reviewing.power < tx}<p class="warn">{t.lowerNote}</p>{/if}
      {/if}
      <button class="link" onclick={() => (isOpen = false)}>{t.close}</button>
    </div>
  {/if}
</li>

<style>
  .row {
    border-bottom: 1px solid var(--line);
  }
  .line {
    display: grid;
    grid-template-columns: 24px 9rem 1fr auto;
    gap: 8px;
    align-items: center;
    min-height: 38px;
    padding: 3px 0;
  }
  input[type='checkbox'] {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .name {
    font-size: 0.84375rem;
    font-weight: 500;
  }
  /* The row's own link: not underlined, as v2's (UI-77). */
  .line button.link {
    text-decoration: none;
    font-weight: 500;
  }
  .note {
    margin: 0 0 6px 32px;
    color: var(--muted);
    font-size: 0.8125rem;
  }
  .value {
    color: var(--muted);
    font-size: 0.8125rem;
  }
  .arrow {
    margin: 0 4px;
  }
  .value strong {
    color: var(--ink);
    font-weight: 600;
  }
  .edit {
    display: grid;
    gap: 8px;
    padding: 4px 0 14px 32px;
  }
  .warn {
    margin: 0 0 8px 32px;
    font-size: 0.8125rem;
  }
  .edit .warn {
    margin-left: 0;
  }
  .tick {
    display: flex;
    gap: 8px;
    align-items: center;
    min-height: 44px;
  }
  .delays {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .delays label {
    display: grid;
    gap: 4px;
    font-size: 0.8125rem;
  }
  .delays input {
    min-width: 0;
  }
  @media (max-width: 560px) {
    .line {
      grid-template-columns: 24px 1fr auto;
    }
    .value {
      grid-column: 2 / 4;
      grid-row: 2;
      padding-bottom: 2px;
    }
  }
</style>
