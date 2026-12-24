<script lang="ts">
  import { sendTexts } from '../text/send';
  import { sending, type Questions } from '../app/send.svelte';
  import { firstPower, isAboveLimit, milliwatts, outputAt } from '../domain/boards';
  import { tickedNames } from '../domain/plan';
  import { SvelteSet } from 'svelte/reactivity';
  import Choice from './Choice.svelte';
  import Foot from './Foot.svelte';

  const { questions }: { questions: Questions } = $props();
  const t = sendTexts;

  const asked = $derived(questions.power);
  // The questions are made once for a run; their first values are where the choice starts.
  // svelte-ignore state_referenced_locally
  let power = $state<number | null>(firstPower(questions.power));
  // svelte-ignore state_referenced_locally
  const removed = new SvelteSet(tickedNames(questions.removable));

  const isAbove = $derived(
    asked.ask === 'amplified' &&
      power !== null &&
      isAboveLimit(asked.board, power, questions.limit),
  );

  const output = $derived.by(() => {
    if (asked.ask !== 'amplified' || power === null) return null;
    const found = outputAt(asked.board, power);
    if (!found) return t.outputUnknown;
    const [dBm, mW] = [String(found.dBm), String(Math.round(milliwatts(found.dBm)))];
    return found.isRough ? t.outputRough(dBm, mW) : t.output(dBm, mW);
  });
  const isRough = $derived(
    asked.ask === 'amplified' && power !== null && !!outputAt(asked.board, power)?.isRough,
  );
  const lowerOptions = $derived<{ value: number | null; label: string }[]>(
    asked.ask === 'lower'
      ? [
          { value: null, label: t.keep(asked.has) },
          { value: asked.setting, label: t.take(asked.setting) },
        ]
      : [],
  );

  const titleOf = (title: string | { en: string }): string =>
    typeof title === 'string' ? title : title.en;

  function tick(name: string, isTicked: boolean): void {
    if (isTicked) removed.add(name);
    else removed.delete(name);
  }
</script>

<h2>{t.questions}</h2>

{#if asked.ask === 'amplified' && power !== null}
  <section>
    <h3>{t.powerTitle}</h3>
    <p class="muted">
      {t.amplified(sending.read?.board ?? '', asked.board.suggested, asked.board.highest)}
    </p>
    <label for="power">{t.powerAt(power)}</label>
    <input id="power" type="range" min="1" max={asked.board.highest} step="1" bind:value={power} />
    <p>{output}</p>
    {#if !isAbove && questions.limit !== null}
      <p class="muted">
        {t.withinLimit(questions.limit, String(Math.round(milliwatts(questions.limit))))}
      </p>
    {/if}
    {#if isAbove && questions.limit !== null}<p class="warn">
        {(isRough ? t.mayBeAbove : t.aboveLimit)(questions.limit)}
      </p>{/if}
  </section>
{:else if asked.ask === 'lower'}
  <section>
    <h3>{t.powerTitle}</h3>
    <p>{t.lowerTitle(sending.read?.board ?? '', asked.has, asked.setting)}</p>
    <p class="muted">{t.lowerAbout}</p>
    <Choice
      label={t.powerTitle}
      value={power}
      options={lowerOptions}
      onchoose={(value: number | null) => {
        power = value;
      }}
    />
  </section>
{/if}

{#if questions.removable.length > 0}
  <section>
    <h3>{t.removeTitle}</h3>
    <p class="muted">{t.removeAbout}</p>
    <ul>
      {#each questions.removable as { region, wider, isDefault } (region.name)}
        <li>
          <label>
            <input
              type="checkbox"
              checked={removed.has(region.name)}
              disabled={isDefault}
              onchange={(event) => {
                tick(region.name, event.currentTarget.checked);
              }}
            />
            <span><code>{region.name}</code> {titleOf(region.title)}</span>
          </label>
          {#if wider}<p class="muted">{t.wider}</p>{/if}
          {#if isDefault}<p class="muted">{t.isDefault}</p>{/if}
        </li>
      {/each}
    </ul>
    {#if questions.staying.length > 0}
      <h3>{t.stayingTitle}</h3>
      <p><code>{questions.staying.join(', ')}</code></p>
    {/if}
  </section>
{/if}

<Foot
  back={t.stop}
  onback={() => {
    sending.answer(null);
  }}
  next={t.sendWith}
  onnext={() => {
    sending.answer({ power, removed });
  }}
/>

<style>
  section {
    margin-bottom: 16px;
  }
  h2 {
    margin: 8px 0;
    font-size: 1rem;
    font-weight: 600;
  }
  h3 {
    margin: 12px 0 6px;
    font-size: 0.9375rem;
    font-weight: 600;
  }
  input[type='range'] {
    width: 100%;
    accent-color: var(--accent);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li label {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 40px;
    font-size: 0.875rem;
    font-weight: 400;
  }
  li p {
    margin: 0 0 6px 30px;
  }
  code {
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
  }
</style>
