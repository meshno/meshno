<script lang="ts">
  import { plan, texts } from '../app/plan.svelte';
  import { isOwnerInfoWrong } from '../domain/commands';
  import { NAME_BYTES, nameStart } from '../domain/names';
  import { bytesOf, type Settings } from '../domain/settings';
  import Choice from './Choice.svelte';
  import Foot from './Foot.svelte';

  const t = texts.naming;

  const start = $derived(plan.place && plan.location ? nameStart(plan.place, plan.location) : '');
  const bytes = $derived(bytesOf(plan.name?.name ?? ''));
  const problem = $derived(plan.name?.problems[0] ?? null);
  const isOwnerWrong = $derived(isOwnerInfoWrong(plan.ownerInfo));
  const share = $derived(plan.settings?.sharePosition.value ?? 'no');
  const at = $derived(
    plan.place ? `${plan.place.lat.toFixed(5)}, ${plan.place.lon.toFixed(5)}` : '',
  );
  const why = $derived(
    problem === 'no place'
      ? t.emptyTitle
      : problem
        ? t.problems[problem]
        : isOwnerWrong
          ? t.ownerLong
          : null,
  );
  const options: { value: Settings['sharePosition']; label: string; about: string }[] = $derived([
    { value: 'no', label: t.shareNo, about: t.shareNoAbout },
    { value: 'pin', label: t.sharePin, about: t.sharePinAbout(at) },
    { value: 'gps', label: t.shareGps, about: t.shareGpsAbout },
  ]);
</script>

<h1 tabindex="-1">{t.title}</h1>
<label for="part">{t.label}</label>
<div class="field">
  <span class="mono">{start}</span>
  <input
    id="part"
    type="text"
    autocomplete="off"
    spellcheck="false"
    placeholder={plan.location?.country.file.examples.place}
    value={plan.part}
    aria-invalid={problem !== null}
    aria-describedby="name-said"
    oninput={({ currentTarget }) => {
      plan.typed = currentTarget.value;
    }}
  />
</div>
<div id="name-said" role="status">
  <div class="meter" class:over={bytes > NAME_BYTES}>
    <code>{plan.name?.name}</code>
    <small>{t.bytes(bytes, NAME_BYTES)}</small>
    <div style:--part={Math.min(1, bytes / NAME_BYTES)}></div>
  </div>
  {#if problem}<p class="warn">{problem === 'no place' ? t.empty : t.problems[problem]}</p>
  {:else}<p class="muted">{plan.typed === null ? t.suggested : t.typed}</p>{/if}
</div>
{#if plan.typed !== null && plan.suggestion !== ''}
  <p>
    <button
      class="small"
      onclick={() => {
        plan.typed = null;
      }}
    >
      {t.useSuggested(plan.suggestion)}
    </button>
  </p>
{/if}

<p class="label">{t.share} · <span class="muted">{t.recommended}</span></p>
<Choice
  label={t.share}
  value={share}
  {options}
  onchoose={(value: Settings['sharePosition']) => {
    plan.changed = { ...plan.changed, sharePosition: value };
  }}
/>
<p class="muted about">{options.find(({ value }) => value === share)?.about}</p>
<p>
  <button
    class="wide"
    aria-pressed={plan.isPicking}
    onclick={() => {
      plan.isPicking = !plan.isPicking;
    }}
  >
    {texts.place.move}
  </button>
</p>

<label for="owner">{t.owner} <span class="muted">{t.recommended}</span></label>
<input
  id="owner"
  type="text"
  placeholder={t.ownerExample}
  bind:value={plan.ownerInfo}
  aria-invalid={isOwnerWrong}
/>
<p class="muted"><b>{t.ownerLead}</b> {t.ownerAbout}</p>

<Foot
  back={texts.frame.back}
  onback={() => {
    plan.go('place');
  }}
  next={t.next}
  onnext={() => {
    plan.go('regions');
  }}
  {why}
/>

<style>
  .field {
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 4px 0 8px;
    padding-left: 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--paper);
  }
  .field:focus-within {
    border-color: var(--accent);
    outline: 3px solid color-mix(in srgb, var(--accent) 30%, transparent);
  }
  .field span {
    white-space: nowrap;
    color: var(--muted);
  }
  .field input {
    border: 0;
    outline: none;
    background: none;
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
  }
  .meter {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 8px 12px;
    align-items: baseline;
    margin-bottom: 8px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--track);
  }
  .meter code,
  .meter small {
    font-size: 0.8125rem;
    line-height: 1.3;
  }
  .meter div {
    grid-column: 1 / -1;
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(
      to right,
      var(--accent) calc(var(--part) * 100%),
      var(--ring) calc(var(--part) * 100%)
    );
  }
  .meter.over div {
    background: var(--warn);
  }
  .label {
    margin: 16px 0 4px;
    font-size: 0.8125rem;
  }
  label[for='part'] {
    font-weight: 400;
  }
  .label .muted,
  label .muted {
    font-weight: 400;
  }
  .about {
    margin: 6px 0 16px;
  }
  small {
    color: var(--muted);
  }
  .wide {
    width: 100%;
  }
</style>
