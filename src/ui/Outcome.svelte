<script lang="ts">
  import { existing as t } from '../text/mesh';
  import { remote } from '../app/remote.svelte';
  import { reviewing } from '../app/review.svelte';
  import { shownCommand } from '../app/send.svelte';

  // At the top of the review after a run: a check mark and one line, or what did not go; what the
  // repeater has now is in the rows below (UI-83, MESH-116).
  const odd = $derived(
    reviewing.sent.filter(({ verdict }) => verdict === 'noted' || verdict === 'unexpected'),
  );
  const renamed = $derived(
    reviewing.sent.some(({ line, verdict }) => line.startsWith('set name ') && verdict === 'done'),
  );
  const back = $derived(reviewing.back);
  const isClean = $derived(
    odd.length === 0 &&
      (back?.back ? back.clock.verdict : 'done') === 'done' &&
      !(reviewing.tuneNote && 'failed' in reviewing.tuneNote),
  );
</script>

<section class="outcome" data-outcome>
  {#if isClean}
    <svg class="check" viewBox="0 0 52 52" aria-hidden="true">
      <circle cx="26" cy="26" r="24" />
      <path d="M14 27 22.5 35.5 38 18" />
    </svg>
    <p class="line">{t.allAnswered}</p>
  {:else}
    <p class="line">{t.someFailed}</p>
  {/if}
  {#if renamed}<p class="muted">{t.newName}</p>{/if}
  {#if back?.back}
    {#if back.clock.verdict !== 'done'}<p class="warn">
        {t.clockProblem(back.clock.reply ?? t.unansweredReply)}
      </p>{/if}
    {#if back.radio}<p class="muted">{t.radioNow(back.radio.replace(/^> /, ''))}</p>{/if}
  {/if}
  {#if reviewing.tuneNote}
    <p class={'right' in reviewing.tuneNote ? 'muted' : 'warn'}>
      {'right' in reviewing.tuneNote
        ? t.tuning.right
        : t.tuning.notTuned(t.tuning.failed[reviewing.tuneNote.failed])}
    </p>
  {/if}
  {#if reviewing.regionsCheck}
    {@const check = reviewing.regionsCheck}
    {#if check.missing.length === 0 && check.left.length === 0}<p class="muted">
        {t.regionsMatch}
      </p>{/if}
    {#if check.missing.length > 0}<p class="warn">
        {t.regionsMissingAfter(check.missing.join(', '))}
      </p>{/if}
    {#if check.left.length > 0}<p class="warn">{t.regionsLeft(check.left.join(', '))}</p>{/if}
  {/if}
  {#if odd.length > 0}
    <ul>
      {#each odd as { line, reply }, i (i)}
        <li>
          <code>{shownCommand(line, false)}</code> → <code>{reply ?? t.unansweredReply}</code>
        </li>
      {/each}
    </ul>
  {/if}
  <div class="advert">
    <p>{t.advertWhy}</p>
    <button disabled={reviewing.advert === 'sending'} onclick={() => void reviewing.sendAdvert()}>
      {reviewing.advert === null ? t.advert : t.advertAgain}
    </button>
    <button
      onclick={() => {
        void remote.disconnect();
      }}
    >
      {t.disconnect}
    </button>
    <p class="muted">{t.advertAbout}</p>
    {#if reviewing.advert}
      <p role="status">
        {reviewing.advert === 'there'
          ? t.adverts.there(remote.repeater?.name ?? '')
          : t.adverts[reviewing.advert]}
      </p>
    {/if}
  </div>
</section>

<style>
  .outcome {
    margin: 4px 0 16px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--line);
  }
  .check {
    display: block;
    width: 56px;
    height: 56px;
    margin: 0 auto 8px;
    fill: none;
    stroke: var(--accent);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .check circle {
    stroke-dasharray: 151;
    stroke-dashoffset: 0;
    opacity: 0.35;
  }
  .check path {
    stroke-dasharray: 40;
    stroke-dashoffset: 0;
  }
  /* Drawn in on the site's curve; still where motion is reduced (UI-15). */
  @media (prefers-reduced-motion: no-preference) {
    .check circle {
      animation: draw 0.6s var(--ease) both;
    }
    .check path {
      animation: draw 0.4s var(--ease) 0.35s both;
    }
  }
  @keyframes draw {
    from {
      stroke-dashoffset: 151;
    }
    to {
      stroke-dashoffset: 0;
    }
  }
  .line {
    margin: 0 0 8px;
    color: var(--ink);
    font-size: 1rem;
    font-weight: 600;
    text-align: center;
  }
  .advert {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .advert p {
    flex-basis: 100%;
    margin: 0;
  }
  ul {
    margin: 0 0 8px;
    padding-left: 1.2em;
    font-size: 0.8125rem;
  }
  code {
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
    overflow-wrap: anywhere;
  }
</style>
