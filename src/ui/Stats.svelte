<script lang="ts">
  import type { Entry } from '../app/mesh';
  import { secondsLeft } from '../domain/progress';
  import { existing as t } from '../text/mesh';
  import Working from './Working.svelte';

  // Next to a bar: how many of how many, the time so far and about how
  // much is left. Seen once a second; said, politely, only when one more is answered (MESH-69, MESH-114).
  interface Props {
    /** The lines of this run, from its first. */
    log: readonly Entry[];
    all: number;
    /** The answered, where the log counts more than the run's own lines. */
    answered?: number;
    /** The total is a guess, as a reading's is. */
    isAbout?: boolean;
    /** False while the run waits for the user, as at a question, or has ended. */
    isRunning?: boolean;
  }
  const { log, all, answered: given, isAbout = false, isRunning = true }: Props = $props();

  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => {
      now = Date.now();
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  });

  const answers = $derived(log.filter(({ state }) => state === 'answered'));
  const done = $derived(Math.min(given ?? answers.length, all));
  const elapsed = $derived(log[0] ? Math.max(0, Math.floor((now - log[0].at) / 1000)) : 0);
  const left = $derived(
    secondsLeft(
      answers.flatMap(({ took }) => (took === undefined ? [] : [took])),
      Math.max(0, all - done),
    ),
  );
</script>

<div class="stats" aria-hidden="true">
  <p>
    {#if isRunning}<Working />{/if}
    <span>{isAbout ? t.stats.ofAbout(done, all) : t.stats.of(done, all)}</span>
    <span>{t.stats.elapsed(elapsed)}</span>
    {#if left !== null}<span>{t.stats.left(left)}</span>{/if}
  </p>
</div>
<p class="said" aria-live="polite">{t.stats.said(done, all)}</p>

<style>
  /* One line, as high as it is when empty: the card does not move as it changes (UI-15). */
  .stats p {
    overflow: hidden;
    margin: 0;
    color: var(--muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .stats {
    margin: 0 0 8px;
  }
  .stats span + span::before {
    content: '·';
    margin: 0 8px;
  }
</style>
