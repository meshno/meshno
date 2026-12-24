<script lang="ts">
  import { plan, texts } from '../app/plan.svelte';
  import type { LimitSetting } from '../domain/regions';

  const { onclose }: { onclose: () => void } = $props();
  const t = texts.limits;

  let dialog = $state<HTMLDialogElement>();
  $effect(() => {
    dialog?.showModal();
    // The heading, not the first field, whose keyboard would cover a phone's dialog (UI-27).
    dialog?.querySelector<HTMLElement>('h1')?.focus();
  });

  /** Those whose field holds what is not taken: said, not dropped (Rule 5). */
  let wrong = $state.raw(new Set<string>());
  const keyOf = ({ country, level }: LimitSetting): string => `${country}.${level ?? ''}`;

  const isChanged = $derived(plan.limitSettings.some((limit) => limit.km !== limit.default));

  function labelOf({ country, level }: LimitSetting): string {
    const file = plan.site.countries.find((one) => one.file.id === country)?.file;
    if (!file) return country;
    if (level === null) return file.abroad.limit?.en ?? t.border;
    return file.levels.find(({ id }) => id === level)?.limit?.en ?? level;
  }

  function set(limit: LimitSetting, text: string): void {
    const { country, level, max } = limit;
    const km = Number(text);
    const isWrong = text.trim() !== '' && !(Number.isFinite(km) && km >= 0 && km <= max);
    wrong = new Set([...wrong].filter((key) => key !== keyOf(limit)));
    if (isWrong) wrong = new Set([...wrong, keyOf(limit)]);
    // An empty field is one being typed: nothing is changed yet.
    if (isWrong || text.trim() === '') return;
    plan.reach = km;
    const { levels = {} } = plan.limits;
    void plan.setLimits(
      level === null
        ? { ...plan.limits, border: km }
        : { ...plan.limits, levels: { ...levels, [country]: { ...levels[country], [level]: km } } },
    );
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="limits-title"
  onclose={() => {
    plan.reach = null;
    onclose();
  }}
  onclick={(event) => {
    if (event.target === dialog) dialog.close();
  }}
>
  <div>
    <h1 id="limits-title" tabindex="-1">{t.title}</h1>
    <p class="muted">{t.about}</p>
    {#each plan.limitSettings as limit (keyOf(limit))}
      <label>
        <span>{labelOf(limit)}</span>
        <input
          type="number"
          min="0"
          max={limit.max}
          step="any"
          value={limit.km}
          aria-invalid={wrong.has(keyOf(limit))}
          onfocus={() => {
            plan.reach = limit.km;
          }}
          onblur={() => {
            plan.reach = null;
          }}
          oninput={({ currentTarget }) => {
            set(limit, currentTarget.value);
          }}
        />
        <span>km</span>
      </label>
      {#if wrong.has(keyOf(limit))}<p class="warn" role="status">{t.range(limit.max)}</p>{/if}
      {#if limit.advisedAgainst}<p class="warn" role="status">{t.warn}</p>{/if}
    {/each}
    <!-- What a limit takes in is shown by the rows and the map behind (ZONE-53, UI-47). -->
    <p class="muted">{t.follow}</p>
    <div class="two">
      <button
        disabled={!isChanged}
        onclick={() => {
          wrong = new Set();
          void plan.setLimits({});
        }}
      >
        {t.back}
      </button>
      <button
        class="filled"
        onclick={() => {
          dialog?.close();
        }}
      >
        {t.done}
      </button>
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(460px, calc(100vw - 32px));
    padding: 0;
    border: 0;
    border-radius: 18px;
    color: var(--ink);
    background: var(--paper);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 55%);
  }
  dialog > div {
    padding: 20px;
  }
  label {
    display: grid;
    grid-template-columns: 1fr 110px auto;
    gap: 10px;
    align-items: center;
    margin-bottom: 8px;
    font-size: 0.875rem;
    font-weight: 400;
  }
  .muted {
    font-size: 0.875rem;
  }
  .two {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    margin-top: 12px;
  }
</style>
