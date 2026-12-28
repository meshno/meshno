<script lang="ts">
  import { sendTexts } from '../text/send';
  import { plan, texts } from '../app/plan.svelte';
  import { hasSerial } from '../app/serial';
  import { jobFor, sending, shownCommand } from '../app/send.svelte';
  import { blockFor, NOT_READ, toPaste, type Refusal } from '../domain/commands';
  import { COPY_FOR, hasAdvertLoc, NEWEST } from '../domain/firmware';
  import Choice from './Choice.svelte';
  import Foot from './Foot.svelte';
  import Run from './Run.svelte';
  import Settings from './Settings.svelte';

  const t = sendTexts;
  /** What was copied: other lines are not. */
  let copied = $state<string | null>(null);
  let copyFailed = $state(false);

  // Here, not in the plan: the commands' code comes with the screens, after the first paint.
  const block = $derived.by(() => {
    if (!plan.place || !plan.isReady) return null;
    return blockFor(
      plan.place,
      plan.site,
      {
        changed: plan.changed,
        limits: plan.limits,
        part: plan.part,
        ownerInfo: plan.ownerInfo,
        adminPassword: plan.adminPassword,
        custom: plan.custom,
      },
      { ...NOT_READ, hasAdvertLoc: hasAdvertLoc(COPY_FOR[plan.copyFor]?.from ?? NEWEST) },
    );
  });
  const lines = $derived(block && 'lines' in block ? toPaste(block.lines) : []);
  const refused = $derived(block && 'refused' in block ? block.refused : []);
  /** A guest password the country publishes is shown (USB-39). */
  const showsGuest = $derived(plan.changed.guestPassword === undefined);
  const at = $derived(
    plan.place ? `${plan.place.lat.toFixed(5)}, ${plan.place.lon.toFixed(5)}` : '',
  );
  const shared = $derived.by(() => {
    const share = plan.settings?.sharePosition.value ?? 'no';
    return share === 'pin' ? t.shared.pin(at) : t.shared[share];
  });
  const canSerial = hasSerial();
  const sayRefusal = (refusal: Refusal): string =>
    t.refusals[refusal] ??
    t.refusedSetting((texts.settings.names as Record<string, string>)[refusal] ?? refusal);
  /** What keeps it from sending (UI-06, USB-01, USB-02). */
  const why = $derived(
    lines.length === 0
      ? refused[0]
        ? sayRefusal(refused[0])
        : t.refusedFoot
      : !canSerial
        ? t.noSerial
        : plan.adminPassword === '' && !plan.noPassword
          ? t.needsPassword
          : null,
  );
  const version = $derived(sending.read?.version);

  const text = $derived(`${lines.join('\n')}\n`);

  /** The part of the block a line starts, by its command (CMD-01); `set radio.` before `set radio`. */
  const PARTS = [
    ['set radio.fem.rxgain ', 'rxgain'],
    ['set radio ', 'radio'],
    ['set txdelay ', 'timing'],
    ['set repeat ', 'passing'],
    ['set name ', 'name'],
    ['region ', 'regions'],
    ['powersaving off', 'awake'],
    ['powersaving on', 'power'],
  ] as const;
  function commentOf(part: (typeof PARTS)[number][1]): string {
    const file = plan.location?.country.file;
    // The country's radio by name only while its numbers are the country's.
    if (part === 'radio')
      return plan.changed.codingRate === undefined && file
        ? t.comments.radio(file.radio.name)
        : t.comments.radioChanged;
    if (part === 'regions') return t.comments.regions(file?.about.blockNote ?? null);
    return t.comments[part];
  }
  /** The lines as shown: each part's comment before its first line (CMD-03). */
  const shown = $derived.by(() => {
    const seen: string[] = [];
    return lines.flatMap((line) => {
      const part = PARTS.find(([start]) => line.startsWith(start))?.[1];
      const command = { text: shownCommand(line, showsGuest), isComment: false };
      if (!part || seen.includes(part)) return [command];
      seen.push(part);
      return [{ text: commentOf(part), isComment: true }, command];
    });
  });

  async function copy(): Promise<void> {
    copyFailed = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = text;
    } catch {
      copyFailed = true;
    }
  }

  async function send(): Promise<void> {
    const job = jobFor();
    if (job) await sending.start(job);
  }
</script>

<svelte:window
  onbeforeunload={(event: BeforeUnloadEvent) => {
    if (sending.isBusy) event.preventDefault();
  }}
/>

<div class="title">
  <h1 tabindex="-1">{t.title}</h1>
  <span class="muted">{version ? t.firmware(version.shown) : t.firmwareLater}</span>
</div>

{#if sending.phase !== 'idle'}
  <Run {showsGuest} onagain={send} />
{:else}
  <label for="admin">{t.admin}</label>
  <input
    id="admin"
    type="text"
    autocomplete="off"
    spellcheck="false"
    placeholder={t.adminPlaceholder}
    disabled={plan.noPassword}
    bind:value={plan.adminPassword}
  />
  <p class="muted">{t.adminAbout}</p>
  <label class="tick">
    <input
      type="checkbox"
      bind:checked={plan.noPassword}
      onchange={() => {
        if (plan.noPassword) plan.adminPassword = '';
      }}
    />
    {t.noPassword}
  </label>
  {#if plan.noPassword}<p class="muted">{t.noPasswordAbout}</p>{/if}

  <details>
    <summary>{t.advanced}</summary>
    <Settings />
  </details>

  <div role="status">
    {#if refused.length > 0}
      <p class="warn">{t.refused}</p>
      <ul class="warn">
        {#each refused as refusal (refusal)}<li>{sayRefusal(refusal)}</li>{/each}
      </ul>
    {/if}
  </div>
  {#if !plan.isReady}<p role="status">
      {plan.failed ? texts.frame.failed : texts.frame.loading}
    </p>{/if}
  {#if lines.length > 0}
    <h2>{t.copyFor}</h2>
    <Choice
      label={t.copyFor}
      value={plan.copyFor}
      options={COPY_FOR.map(({ from, to }, value) => ({ value, label: t.releases(from, to) }))}
      onchoose={(value: number) => {
        plan.copyFor = value;
      }}
    />
    <p class="muted">{t.copyForAbout}</p>
    <section class="block terminal" lang="en">
      <div class="head">
        <span>{t.lines(lines.length)}</span>
        <button class="small" onclick={copy}>{copied === text ? t.copied : t.copy}</button>
      </div>
      <pre>{#each shown as { text: line, isComment }, i (i)}<span class:comment={isComment}
            >{line}</span
          >{/each}</pre>
    </section>
    <div role="status">
      {#if copyFailed}<p class="warn">{t.copyFailed}</p>{/if}
    </div>
    <p class="muted">{t.copyHasPasswords} {t.byHand}</p>
    <p class="muted">{shared}</p>
    <p class="muted">{t.power}</p>
    <p class="muted">{t.timing}</p>
    <p>{t.reset}</p>
  {/if}
  <div role="status">
    {#if sending.portProblem}<p class="warn">{t.port[sending.portProblem]}</p>{/if}
  </div>

  <Foot
    back={texts.frame.back}
    onback={() => {
      plan.go('regions');
    }}
    next={t.connect}
    onnext={send}
    {why}
  />
{/if}

<style>
  .title {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: 12px;
  }
  .title span {
    padding: 4px 10px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ink) 7%, transparent);
    font-size: 0.78rem;
  }
  .tick {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 40px;
    font-size: 0.875rem;
    font-weight: 400;
  }
  details {
    margin-bottom: 16px;
  }
  summary {
    min-height: 44px;
    padding: 10px 0;
    cursor: pointer;
    font-size: 0.875rem;
  }
  .block {
    margin: 0 0 12px;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 8px 8px 14px;
    border-bottom: 1px solid rgb(255 255 255 / 12%);
    color: rgb(232 237 242 / 70%);
    font-size: 0.8125rem;
  }
  .head button {
    border-color: rgb(255 255 255 / 28%);
  }
  .head button:hover {
    border-color: var(--on-block);
  }
  /* Neither sent nor copied, not even by hand (CMD-03). */
  pre span {
    display: block;
  }
  .comment {
    opacity: 0.6;
    user-select: none;
  }
  pre {
    margin: 0;
    padding: 12px 14px 14px;
    overflow-x: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font:
      0.75rem/1.6 'IBM Plex Mono',
      ui-monospace,
      monospace;
  }
</style>
