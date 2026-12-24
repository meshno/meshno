<script lang="ts">
  import { existing } from '../text/mesh';
  import { plan } from '../app/plan.svelte';
  import { remote } from '../app/remote.svelte';
  import { reviewing } from '../app/review.svelte';
  import { shownCommand } from '../app/send.svelte';
  import Foot from './Foot.svelte';
  import Bar from './Bar.svelte';
  import Stats from './Stats.svelte';
  import Working from './Working.svelte';
  import History from './History.svelte';

  // Tuning and what it found, sending over the mesh, a stopped run, the restart and done (UI-81 to
  // UI-83, TIME-30 to TIME-67, MESH-110 to MESH-132).
  const t = existing;
  const tuning = $derived(reviewing.tuning);
  /** `clock sync` goes first (TIME-42). */
  const all = $derived(reviewing.lines.length + 1);
  const answered = $derived(reviewing.sent.length);
  const end = $derived(reviewing.end);
  const at = $derived(end && end.end !== 'sent' ? end.at : null);
  const atLine = $derived(
    at === null
      ? ''
      : shownCommand(at === 0 ? 'clock sync' : (reviewing.lines[at - 1] ?? ''), false),
  );
  /** MESH-113: regions sent, but `region save` not answered as done. */
  const regionsMayGo = $derived(
    reviewing.sent.some(({ line, verdict }) => line.startsWith('region ') && verdict === 'done') &&
      !reviewing.sent.some(({ line, verdict }) => line === 'region save' && verdict === 'done'),
  );
</script>

{#if reviewing.stage === 'tuning' && tuning}
  <div class="head">
    <h1 tabindex="-1">{t.tuning.title}</h1>
    <span class="muted">{t.tuning.nothingSent}</span>
  </div>
  <Bar label={t.tuning.title} value={tuning.done} step={0.1} isWaiting={tuning.round === 0} />
  <div class="status">
    <p role="status">
      <Working />
      {tuning.round === 0
        ? t.tuning.reading(tuning.found)
        : t.tuning.round(tuning.round, tuning.silenceLeft, tuning.found)}
    </p>
    {#if tuning.round > 0}
      <button
        class="link"
        onclick={() => {
          reviewing.stopAsking();
        }}
      >
        {t.tuning.stopAsking}
      </button>
    {/if}
  </div>
  <History log={remote.log.slice(reviewing.logFrom)} />
  <Foot
    back={t.tuning.backToReview}
    onback={() => {
      reviewing.stop();
    }}
  />
{:else if reviewing.stage === 'sending'}
  <h1 tabindex="-1">{t.sending}</h1>
  <Bar label={t.sending} value={answered / all} step={1 / all} isWaiting />
  <Stats log={remote.log.slice(reviewing.logFrom)} {all} {answered} />
  <p class="muted">{t.sendingAbout}</p>
  <History log={remote.log.slice(reviewing.logFrom)} />
  <div class="foot">
    <button
      onclick={() => {
        reviewing.stop();
      }}
    >
      {t.stop}
    </button>
  </div>
{:else if reviewing.stage === 'restarting'}
  <h1 tabindex="-1">{t.restarting}</h1>
  <progress></progress>
  <p class="muted">{t.restartingAbout}</p>
  <History log={remote.log.slice(reviewing.logFrom)} />
  <div class="foot">
    <button
      onclick={() => {
        reviewing.stop();
      }}
    >
      {t.stop}
    </button>
  </div>
{:else if reviewing.stage === 'stopped' && end && end.end !== 'sent'}
  <h1 tabindex="-1">{t.stoppedAt[end.end](atLine)}</h1>
  <p>{t.setSoFar}</p>
  {#if regionsMayGo}<p class="warn">{t.regionsMayGo}</p>{/if}
  <details>
    <summary>{t.history}</summary>
    <History log={remote.log.slice(reviewing.logFrom)} />
  </details>
  <div class="actions">
    {#if end.end === 'refused'}
      <button
        class="filled"
        onclick={() => {
          reviewing.backToReview();
          void remote.readAgain();
        }}
      >
        {t.readIntoReview}
      </button>
    {:else}
      <button class="filled" onclick={() => void reviewing.goOn()}>{t.goOn}</button>
    {/if}
  </div>
  <Foot back={t.backToList} onback={() => void remote.backToList()} />
{:else if reviewing.stage === 'notBack'}
  <h1 tabindex="-1">{t.notBack}</h1>
  <p>{t.notBackAbout}</p>
  <div class="actions">
    <button class="filled" onclick={() => void reviewing.waitAgain()}>{t.waitAgain}</button>
  </div>
  <Foot back={t.backToList} onback={() => void remote.backToList()} />
{/if}
{#if plan.step === 'send' && reviewing.stage === 'review'}
  <Foot back={t.backToList} onback={() => void remote.backToList()} />
{/if}

<style>
  .foot,
  .actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    margin: 12px 0;
  }
</style>
