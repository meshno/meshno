<script lang="ts">
  import Bar from './Bar.svelte';
  import { sendTexts } from '../text/send';
  import { plan, texts } from '../app/plan.svelte';
  import { logText, sending, shownCommand, shownReply } from '../app/send.svelte';
  import { isAtLeast } from '../domain/firmware';
  import { afterSave } from '../domain/plan';
  import { existing } from '../text/mesh';
  import Foot from './Foot.svelte';
  import Questions from './Questions.svelte';

  const { showsGuest, onagain }: { showsGuest: boolean; onagain: () => void } = $props();
  const t = sendTexts;

  let now = $state(Date.now());
  $effect(() => {
    if (sending.waitingSince === null) return;
    const timer = setInterval(() => {
      now = Date.now();
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  });
  /** The run waited 6 s before it said so (USB-15). */
  const waited = $derived(
    sending.waitingSince === null
      ? 0
      : 6 + Math.max(0, Math.round((now - sending.waitingSince) / 1000)),
  );

  const outcome = $derived(sending.outcome);
  /** USB-45: with EasySkyMesh 18 or newer, its times are said too. */
  const isFromEasySkyMesh18 = $derived.by(() => {
    const version = sending.read?.version;
    if (!version?.isEasySkyMesh || typeof version.release === 'string') return false;
    return isAtLeast(version.release, [1, 18, 0]);
  });
  const sent = $derived(sending.sentFrom < 0 ? [] : sending.log.slice(sending.sentFrom));
  const verdicts = ['done', 'noted', 'unexpected', 'refused'];
  /** `time` and the block but its last two lines, which are not answered (USB-26, USB-36). */
  const all = $derived(Math.max(0, sending.lines.length - 1));
  const answered = $derived(
    sending.phase === 'sending' || outcome?.end === 'sent'
      ? Math.min(all, sent.filter(({ state }) => verdicts.includes(state)).length)
      : 0,
  );
  const notes = $derived(
    sending.log.filter(({ state }) => state === 'noted' || state === 'unexpected'),
  );
  const chat = $derived(plan.location?.country.file.community.find(({ kind }) => kind === 'chat'));
  /** REG-29, after saving. */
  const afterSaving = $derived(
    outcome?.end === 'sent' && outcome.table !== null && outcome.table !== 'unread'
      ? afterSave(outcome.table, sending.wanted, sending.removed)
      : { missing: [], left: [] },
  );
  const stopWhy = $derived.by(() => {
    if (outcome?.end !== 'stopped') return '';
    if (outcome.why !== 'decided') return t.stoppedWhy[outcome.why];
    const decided = sending.decided;
    if (decided?.why === 'tooMany')
      return t.stoppedWhy.tooMany(decided.names.length, decided.names.join(', '));
    return t.stoppedWhy[decided?.why ?? 'user'];
  });

  /** The newest line stays in view, also where a run stopped (USB-36). */
  function toEnd(list: HTMLElement): void {
    $effect(() => {
      if (sending.log.length === 0) return;
      // Once its lines are laid out.
      const frame = requestAnimationFrame(() => {
        list.scrollTop = list.scrollHeight;
      });
      return () => {
        cancelAnimationFrame(frame);
      };
    });
  }

  let copied = $state(false);
  async function copyLog(): Promise<void> {
    try {
      await navigator.clipboard.writeText(logText(sending.log, showsGuest));
      copied = true;
    } catch {
      copied = false;
    }
  }
</script>

{#snippet log(entries: typeof sending.log)}
  <ol class="log terminal" lang="en" {@attach toEnd}>
    {#each entries as { command, state, reply }, at (at)}
      <li class={state}>
        <code>{shownCommand(command, showsGuest)}</code>
        <span>
          {t.states[state]}{#if reply !== null}: <code>{shownReply(command, reply)}</code>{/if}
        </span>
      </li>
    {/each}
  </ol>
{/snippet}

<div role="status" aria-live="polite">
  {#if sending.phase === 'connecting'}
    {#if sending.waitingSince === null}
      <p>{t.connecting}</p>
    {:else}
      <h2>{t.waiting}</h2>
      <!-- Not read out second by second (UI-96). -->
      <p aria-live="off">{t.waited(waited)}</p>
      <p class="muted">{t.waitingAbout}</p>
    {/if}
  {:else if sending.phase === 'reading'}
    <h2>{t.reading}</h2>
  {:else if sending.phase === 'stopping'}
    <h2>{t.stopping}</h2>
  {:else if sending.phase === 'sending'}
    <h2>{t.progress(answered, all)}</h2>
    <Bar label={t.progress(answered, all)} value={answered / all} step={1 / all} isWaiting />
  {/if}
</div>

{#if sending.read?.table.mayLack}<p class="warn">{t.mayLack}</p>{/if}

{#if sending.phase === 'questions' && sending.questions}
  <Questions questions={sending.questions} />
{:else if sending.phase === 'stopping'}
  {@render log(sending.log)}
{:else if sending.phase === 'connecting' || sending.phase === 'reading' || sending.phase === 'sending'}
  {@render log(sending.log)}
  <Foot
    back={sending.phase === 'connecting' ? t.cancel : t.stop}
    onback={() => {
      sending.stop();
    }}
  />
{:else if outcome?.end === 'refused'}
  <h2>{t.refusedTitle}</h2>
  <p>
    {outcome.why === 'silent'
      ? t.refusedWhy.silent
      : t.refusedWhy[outcome.why](outcome.found ?? '')}
  </p>
  {#if outcome.why === 'silent'}
    <ul>
      {#each t.causes as cause (cause)}<li>{cause}</li>{/each}
    </ul>
  {/if}
  <Foot
    back={texts.frame.back}
    onback={() => {
      sending.close();
    }}
    next={t.tryAgain}
    onnext={onagain}
  />
{:else if outcome?.end === 'stopped'}
  <h2>{t.stoppedTitle}</h2>
  <p>{stopWhy}</p>
  {#if outcome.line}<p>{t.stoppedAt(shownCommand(outcome.line, showsGuest))}</p>{/if}
  {#if sending.sentFrom < 0}
    <p>{t.nothingChanged}</p>
  {:else}
    <ul>
      {#each t.stoppedAbout as about (about)}<li>{about}</li>{/each}
    </ul>
  {/if}
  {#if outcome.mayBeOff}<p class="warn">{t.mayBeOff}</p>{/if}
  <p class="actions">
    <button class="small" onclick={copyLog}>{copied ? t.copied : t.copyLog}</button>
    {#if chat}<a href={chat.url} target="_blank" rel="noreferrer">{t.chat(chat.label.en)}</a>{/if}
  </p>
  <details>
    <summary>{t.logTitle}</summary>
    {@render log(sending.log)}
  </details>
  <Foot
    back={texts.frame.back}
    onback={() => {
      sending.close();
    }}
    next={t.sendAgain}
    onnext={onagain}
  />
{:else if outcome?.end === 'sent'}
  <h2>{t.doneTitle(plan.name?.name ?? '')}</h2>
  <p>{t.restarting}</p>
  {#if notes.length > 0}
    <p>{t.notes}</p>
    {@render log(notes)}
  {/if}
  {#if outcome.table === 'unread'}<p class="warn">{t.unread}</p>{/if}
  {#if afterSaving.missing.length > 0}
    <p class="warn">{t.afterRegions(afterSaving.missing.join(', '))}</p>
  {/if}
  {#if afterSaving.left.length > 0}
    <p class="warn">{t.afterLeft(afterSaving.left.join(', '))}</p>
  {/if}
  <ol class="next">
    <li>
      <strong>{t.checkTitle}</strong>
      {t.checkText(plan.location?.country.file.radio.name ?? '')}
    </li>
    <li><strong>{t.installTitle}</strong> {t.installText}</li>
    <li>
      <strong>{t.tuneTitle}</strong>
      {t.tuneText(texts.start.existing, existing.timing.choice, existing.timing.auto)}
    </li>
  </ol>
  <!-- How long it listens on USB, said only where power saving was sent on (USB-45). -->
  {#if sending.lines.includes('powersaving on')}
    <h3>{t.goodToKnow}</h3>
    <p class="muted">{isFromEasySkyMesh18 ? t.listens18 : t.listens}</p>
  {/if}
  <button
    class="wide"
    onclick={() => {
      sending.close();
      plan.chooseTask('companion');
    }}
  >
    {t.companion}
    <small>{t.companionAbout}</small>
  </button>
  <button
    class="wide"
    onclick={() => {
      sending.close();
      plan.startOver();
    }}
  >
    {t.another}
    <small>{t.anotherAbout}</small>
  </button>
{/if}

<style>
  h2 {
    margin: 8px 0;
    font-size: 1rem;
    font-weight: 600;
  }
  .log {
    margin: 0 0 12px;
    padding: 10px 14px;
    max-height: 40vh;
    overflow-y: auto;
    list-style: none;
    font-size: 0.85rem;
  }
  .log li {
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
    justify-content: space-between;
    padding: 2px 0;
  }
  .log span {
    opacity: 0.75;
    white-space: pre-wrap;
  }
  .log .refused span,
  .log .unanswered span,
  .log .unexpected span {
    opacity: 1;
    font-weight: 600;
  }
  code {
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    gap: 16px;
    align-items: center;
  }
  summary {
    min-height: 44px;
    padding: 10px 0;
    cursor: pointer;
  }
  .next li {
    margin-bottom: 8px;
  }
  .wide small {
    display: block;
    font-weight: 400;
  }
  .wide {
    width: 100%;
    margin: 8px 0 12px;
  }
  .next strong {
    display: block;
  }
  a {
    color: var(--accent);
  }
</style>
