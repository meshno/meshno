<script lang="ts">
  import { plan, sayPlace, supported, texts } from '../app/plan.svelte';
  import { moreOf } from '../domain/names';
  import { linkTexts } from '../text/link';
  import Foot from './Foot.svelte';

  const t = texts.place;
  const { location } = $derived(plan);
  const heading = $derived(location ? sayPlace(location) : '');
</script>

<p class="ask">{t.title}</p>
<h1 tabindex="-1">{heading}</h1>
{#if plan.place && location}
  <dl>
    {#each moreOf(location) as { level, name } (level.id)}
      <div>
        <dt>{level.label.en}</dt>
        <dd>{name}</dd>
      </div>
    {/each}
    <div>
      <dt>{t.coordinate}</dt>
      <dd class="mono">{plan.place.lat.toFixed(5)}, {plan.place.lon.toFixed(5)}</dd>
    </div>
  </dl>
  <p>
    <button
      class="wide"
      aria-pressed={plan.isPicking}
      onclick={() => {
        plan.isPicking = !plan.isPicking;
      }}
    >
      {t.move}
    </button>
  </p>
  {#if plan.isPicking}<p role="status">{t.moving}</p>{/if}
  {#if plan.isRefused}
    <p class="warn" role="status">
      {texts.find.refused(supported)}
    </p>
  {/if}
  <p class="muted">{location.country.file.place.hint.en}</p>
  <p class="muted">{linkTexts.holds}</p>
{/if}
<Foot
  back={t.again}
  onback={() => {
    plan.go('find');
  }}
  next={t.yes}
  onnext={() => {
    plan.go('name');
  }}
/>

<style>
  .ask {
    margin: 0 0 2px;
    color: var(--muted);
    font-size: 0.875rem;
  }
  h1 {
    font-size: 1.5625rem;
    letter-spacing: -0.01em;
  }
  dl {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 20px;
    margin: 12px 0 16px;
    border-top: 1px solid var(--line);
  }
  dl > div {
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
  }
  dt {
    color: var(--muted);
    font-size: 0.8125rem;
  }
  dd {
    margin: 0;
    font-weight: 600;
  }
  dd.mono {
    font-size: 0.875rem;
  }
  .wide {
    width: 100%;
  }
</style>
