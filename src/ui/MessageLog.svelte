<script lang="ts">
  import type { Simulation, Step } from '../app/simulated.svelte';
  import { HEAT, HOTTEST } from '../map/heat';
  import type { Theme } from '../map/map';
  import { MESSAGE_COLOURS } from '../map/packets';
  import { kmText } from '../map/path';
  import { pageTexts } from '../text/pages';
  import Choice from './Choice.svelte';

  // The simulated mesh's messages, the newest first; one pressed shows its path and its
  // region (MAP-100).
  const { simulation, theme }: { simulation: Simulation; theme: Theme } = $props();
  const t = pageTexts.log;
  const detail = $derived(simulation.detail);
  const repeater = $derived(simulation.repeater);
  const percent = (part: number): number => Math.round(part * 100);
  /** The heat's colours along a bar, and how far along it a part of the time is. */
  const SCALE = `linear-gradient(90deg, ${HEAT.map(
    ([busy, colour]) => `${colour} ${String(percent(busy / HOTTEST))}%`,
  ).join(', ')})`;
  const along = (busy: number): string => `${String(percent(Math.min(busy / HOTTEST, 1)))}%`;
  /** Its region by name and code, as soon as the name has come. */
  const route = $derived.by(() => {
    if (!detail?.region) return t.routes.flood;
    const { region, regionName } = detail;
    return t.routes.region(regionName ? `${regionName} (${region})` : region);
  });

  /** What a step of a conversation is. */
  function sayStep({ type, isDirect, from, to, attempt }: Step): string {
    const { steps } = t;
    if (type === 'path')
      return isDirect ? steps.pathDirect(from, to ?? '') : steps.pathFlood(from, attempt);
    if (type === 'ack') return isDirect ? steps.ackDirect(from) : steps.ackFlood(from);
    if (attempt > 1)
      return isDirect ? steps.againDirect(from, attempt) : steps.againFlood(from, attempt);
    return isDirect ? steps.textDirect(from) : steps.textFlood(from);
  }
  function arrowOf({ type, isDirect, attempt }: Step): string {
    const { arrows } = t;
    if (type === 'path') return isDirect ? arrows.pathDirect : arrows.pathFlood;
    return type === 'ack' ? arrows.ack : arrows.text(attempt);
  }
  /** The chosen step may be far down the pane; the page itself is not moved. */
  const intoView = (element: HTMLElement): void => {
    element.scrollIntoView({ block: 'nearest' });
  };
  function outcomeOf({
    isAcked,
    hasArrived,
    isOver,
    repeated,
    lost,
  }: Step): keyof typeof t.outcomes {
    if (isAcked) return 'acked';
    if (hasArrived) return 'arrived';
    if (!isOver) return 'underWay';
    return repeated === 0 && lost > 0 ? 'unheard' : 'lost';
  }
</script>

{#snippet heat(busy: number | null)}
  <span class="scale" style:background={SCALE}>
    {#if busy !== null}<i style:left={along(busy)}></i>{/if}
  </span>
{/snippet}

{#snippet path(label: string, nodes: { index: number; name: string; hash: string | null }[])}
  <p class="path">
    {label}
    {#each nodes as { index, name, hash }, i (i)}
      {#if i > 0}<span class="to">→</span>{/if}
      {#if hash}
        <button
          class="hop"
          onclick={() => {
            simulation.press(index);
          }}
        >
          {name}<code>{hash}</code>
        </button>
      {:else}<span class="hop">{name}</span>{/if}
    {/each}
  </p>
{/snippet}

<div class="panes" class:open={detail ?? repeater}>
  <section class="log" aria-labelledby="log-title">
    <h2 id="log-title">{t.title}</h2>
    <p>{t.about}</p>
    <div class="setup">
      <Choice
        label={t.setup}
        value={simulation.hasRegions}
        options={[
          { value: false, label: t.before },
          { value: true, label: t.after },
        ]}
        onchoose={(hasRegions: boolean) => {
          simulation.setRegions(hasRegions);
        }}
      />
    </div>
    <button
      class="air"
      aria-pressed={simulation.isHeat}
      onclick={() => {
        simulation.setHeat(!simulation.isHeat);
      }}
    >
      <span>
        {simulation.busy === null ? t.air.waiting : t.air.average(percent(simulation.busy))}
      </span>
      <b>{simulation.isHeat ? t.air.hide : t.air.show}</b>
      {@render heat(simulation.busy)}
    </button>
    <div class="rows">
      <table>
        <thead>
          <tr>
            {#each t.head as name (name)}<th scope="col">{name}</th>{/each}
          </tr>
        </thead>
        <tbody>
          {#each simulation.log as message (message.thread)}
            <tr
              class:chosen={detail?.thread === message.thread}
              style:--colour={MESSAGE_COLOURS[theme][message.colour]}
            >
              <td>
                <!-- Its press takes in the whole row. -->
                <button
                  aria-pressed={detail?.thread === message.thread}
                  onclick={() => {
                    // Any step of a conversation is let go by its row.
                    simulation.choose(detail?.thread === message.thread ? detail.id : message.id);
                  }}
                >
                  <span class="dot" class:over={message.isOver}></span>
                  <span class="from">{message.from}</span>
                  {#if message.to}<span class="to">→</span><span class="from">
                      {message.to}
                    </span>{/if}
                </button>
              </td>
              <td>{message.to === null ? t.channel : t.dm}</td>
              <td>
                {#if message.region}<code>{message.region}</code>{:else}
                  {message.isDirect ? t.direct : t.flood}
                {/if}
              </td>
              <td>{message.repeated}</td>
              <td>{message.hops}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>
  {#if repeater}
    <section class="detail repeater" aria-labelledby="repeater-title">
      <header>
        <h2 id="repeater-title">{repeater.name}</h2>
        <button
          class="close"
          aria-label={t.close}
          onclick={() => {
            simulation.press(null);
          }}
        >
          ×
        </button>
      </header>
      <p>
        {repeater.isHill ? t.air.hill(repeater.height) : t.air.town}
        {t.air.neighbours(repeater.neighbours)}
      </p>
      <dl>
        <dt>{t.air.busy} <b>{percent(repeater.busy)} %</b> <small>{t.air.over}</small></dt>
        <dd>{@render heat(repeater.busy)}{t.air.busyAbout}</dd>
        <dt>{t.air.own} <b>{(repeater.own * 100).toFixed(1)} %</b> <small>{t.air.over}</small></dt>
        <dd>{t.air.ownAbout(repeater.dutyCycle)}</dd>
        <dt>{t.air.left} <b>{percent(repeater.left)} %</b></dt>
        <dd>
          <span class="scale tank"><i style:width={`${String(percent(repeater.left))}%`}></i></span>
          {t.air.leftAbout}
        </dd>
      </dl>
    </section>
  {:else if detail}
    <section
      class="detail"
      aria-labelledby="detail-title"
      style:--colour={MESSAGE_COLOURS[theme][detail.colour]}
    >
      <header>
        <h2 id="detail-title">{detail.steps[0] ? t.conversation : detail.from}</h2>
        <button
          class="close"
          aria-label={t.close}
          onclick={() => {
            simulation.choose(detail.id);
          }}
        >
          ×
        </button>
      </header>
      {#if detail.steps.length === 0}
        <p>{t.toChannel} {route}</p>
        <p>{t.counts(detail.repeated, detail.hops)}</p>
        {@render path(t.longest, detail.path)}
      {:else}
        <!-- One end on each side, and each step an arrow between them. -->
        <div class="ends" aria-hidden="true">
          <b>{detail.steps[0]?.from}</b>
          {#if detail.km !== null}<span>{t.apart(kmText(detail.km))}</span>{/if}
          <b>{detail.steps[0]?.to}</b>
        </div>
        <ol>
          {#each detail.steps as step (step.id)}
            {@const outcome = outcomeOf(step)}
            <li
              class={outcome}
              class:back={step.isBack}
              class:chosen={step.id === detail.id}
              {@attach step.id === detail.id && intoView}
            >
              <button
                aria-pressed={step.id === detail.id}
                aria-label={`${sayStep(step)} ${t.outcomes[outcome]}.`}
                onclick={() => {
                  if (step.id !== detail.id) simulation.choose(step.id);
                }}
              >
                <span class="label">
                  {arrowOf(step)}
                  <small>
                    {#if step.region}<code>{step.region}</code>{:else}
                      {step.isDirect ? t.direct : t.flood}
                    {/if}
                  </small>
                </span>
                <span class="arrow"></span>
              </button>
              {#if step.id === detail.id}
                <div class="more">
                  <p>{sayStep(step)}</p>
                  <p>
                    <b>{t.outcomes[outcome]}</b> · {t.counts(step.repeated, step.hops)}
                  </p>
                  {@render path(t.path, detail.path)}
                </div>
              {/if}
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  {/if}
</div>

<style>
  .panes {
    position: absolute;
    top: 12px;
    right: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 410px;
    /* Over the map's buttons. */
    max-height: calc(100% - 170px);
    pointer-events: none;
  }
  section {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    pointer-events: auto;
    padding: 12px 8px 8px;
    border: 1px solid var(--line);
    border-radius: 14px;
    color: var(--ink);
    background: color-mix(in srgb, var(--paper) 82%, transparent);
    backdrop-filter: blur(12px);
    box-shadow: 0 4px 18px rgb(0 0 0 / 14%);
  }
  .log {
    flex: 0 1 auto;
    min-height: 190px;
    max-height: 520px;
  }
  /* Only the rows give way. */
  .log > :not(.rows) {
    flex: none;
  }
  .open .log {
    flex: none;
    max-height: 280px;
  }
  .detail {
    flex: 0 1 auto;
    min-height: 0;
    overflow-y: auto;
    border-left: 3px solid var(--colour);
  }
  header {
    display: flex;
    gap: 8px;
    align-items: start;
    justify-content: space-between;
  }
  .close {
    flex: none;
    justify-content: center;
    width: 28px;
    height: 28px;
    margin: -6px 0 0;
    font-size: 1.1rem;
  }
  .path {
    margin: 4px 8px;
    line-height: 1.6;
  }
  .path .to {
    margin: 0 2px;
  }
  .path .hop {
    display: inline;
    width: auto;
    min-height: 0;
    padding: 0;
    border-radius: 4px;
    font-size: inherit;
    font-weight: 400;
    line-height: inherit;
  }
  button.hop:hover {
    text-decoration: underline;
  }
  .air {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 5px 8px;
    width: auto;
    margin: 0 8px 10px;
    padding: 0;
    font-size: 0.75rem;
    font-weight: 400;
  }
  .air b {
    color: var(--accent);
    font-weight: 600;
  }
  .scale {
    position: relative;
    display: block;
    grid-column: 1 / -1;
    height: 8px;
    border-radius: 4px;
  }
  .scale i {
    position: absolute;
    top: -3px;
    width: 4px;
    height: 14px;
    margin-left: -2px;
    border: 1px solid var(--paper);
    border-radius: 3px;
    background: var(--ink);
    transition: left 0.6s;
  }
  .tank {
    overflow: hidden;
    background: var(--track);
  }
  .tank i {
    top: 0;
    left: 0;
    height: 100%;
    margin: 0;
    border: 0;
    border-radius: 0;
    background: var(--accent);
  }
  .repeater {
    border-left-color: var(--ink);
  }
  dl {
    margin: 8px 8px 0;
    font-size: 0.8125rem;
  }
  dd {
    margin: 2px 0 10px;
    color: var(--muted);
    font-size: 0.75rem;
  }
  dd .scale {
    margin: 5px 0;
  }
  dt b {
    font-variant-numeric: tabular-nums;
  }
  dt small {
    color: var(--muted);
    font-size: 0.75rem;
  }
  .hop {
    white-space: nowrap;
    color: var(--ink);
  }
  .hop code {
    margin-left: 4px;
    color: var(--muted);
  }
  ol {
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
  }
  .ends {
    display: flex;
    gap: 8px;
    align-items: baseline;
    justify-content: space-between;
    margin: 8px 8px 0;
    color: var(--muted);
    font-size: 0.75rem;
  }
  .ends b {
    flex: 1 1 0;
    color: var(--ink);
    font-weight: 600;
  }
  .ends b:last-child {
    text-align: right;
  }
  /* The two ends' lines go down on each side of all the steps. */
  ol {
    border-inline: 2px solid var(--line);
    margin-inline: 12px;
  }
  li.chosen {
    background: color-mix(in srgb, var(--colour) 12%, transparent);
  }
  li button {
    display: block;
    width: 100%;
    padding: 5px 0 7px;
    border-radius: 0;
    font-size: 0.75rem;
    font-weight: 500;
    line-height: 1.3;
    text-align: left;
  }
  li button:hover {
    background: color-mix(in srgb, var(--colour) 8%, transparent);
  }
  .label {
    display: block;
    padding: 0 10px 3px;
  }
  .back .label {
    text-align: right;
  }
  .label small {
    color: var(--muted);
    font-size: inherit;
    font-weight: 400;
  }
  /* To the other side when it arrived; dashed while under way; cut short, with a cross, when it did
     not. */
  .arrow {
    position: relative;
    display: block;
    height: 9px;
    margin-right: 1px;
    color: var(--colour);
  }
  .back .arrow {
    margin: 0 0 0 1px;
    transform: scaleX(-1);
  }
  .arrow::before {
    position: absolute;
    top: 3.5px;
    right: 5px;
    left: 0;
    border-top: 2px solid;
    content: '';
  }
  .arrow::after {
    position: absolute;
    top: 0;
    right: 0;
    border: 4.5px solid transparent;
    border-right: 0;
    border-left: 8px solid;
    content: '';
  }
  .underWay .arrow::before {
    border-top-style: dashed;
  }
  .lost .arrow,
  .unheard .arrow {
    color: var(--muted);
  }
  .lost .arrow::before {
    right: 40%;
  }
  .unheard .arrow::before {
    right: 80%;
  }
  .lost .arrow::after,
  .unheard .arrow::after {
    top: -3px;
    right: calc(40% - 12px);
    border: 0;
    font-size: 0.75rem;
    font-weight: 700;
    line-height: 15px;
    content: '✕';
  }
  .unheard .arrow::after {
    right: calc(80% - 12px);
  }
  .more {
    padding: 0 2px 7px;
  }
  .more p + p {
    margin-top: 3px;
  }
  .more b {
    color: var(--ink);
    font-weight: 500;
  }
  /* A phone's sheet leaves no room for it. */
  @media (max-width: 1000px) {
    .panes {
      display: none;
    }
  }
  h2,
  p {
    margin: 0 8px;
  }
  h2 {
    font-size: 0.875rem;
  }
  p {
    color: var(--muted);
    font-size: 0.75rem;
  }
  .setup {
    margin: 10px 8px;
  }
  .rows {
    overflow-y: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 0.75rem;
    line-height: 1.2;
  }
  th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 4px;
    color: var(--muted);
    background: var(--paper);
    font-weight: 500;
    text-align: right;
  }
  th:nth-child(n + 2) {
    width: 52px;
  }
  th:nth-child(3) {
    width: 72px;
  }
  th:nth-child(4) {
    width: 60px;
  }
  th:nth-child(n + 5) {
    width: 38px;
  }
  th:nth-child(-n + 3) {
    text-align: left;
  }
  th:first-child {
    padding-left: 24px;
  }
  tbody tr {
    position: relative;
  }
  tbody tr:hover {
    background: var(--sunk);
  }
  tr.chosen,
  tr.chosen:hover {
    background: color-mix(in srgb, var(--colour) 16%, transparent);
  }
  td {
    overflow: hidden;
    height: 26px;
    padding: 0 4px;
    border-top: 1px solid var(--line);
    font-variant-numeric: tabular-nums;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  td:nth-child(-n + 3) {
    text-align: left;
  }
  td:nth-child(n + 2) {
    color: var(--muted);
  }
  button {
    display: flex;
    gap: 5px;
    align-items: center;
    width: 100%;
    min-height: 0;
    padding: 0 2px;
    border: 0;
    color: inherit;
    background: none;
    font-size: inherit;
    font-weight: 500;
    text-align: left;
  }
  td button::after {
    position: absolute;
    inset: 0;
    content: '';
  }
  .dot {
    flex: none;
    box-sizing: border-box;
    width: 9px;
    height: 9px;
    border: 2px solid var(--colour);
    border-radius: 50%;
    background: var(--colour);
  }
  /* Nobody passes it on any more. */
  .dot.over {
    background: none;
  }
  .to {
    color: var(--muted);
  }
  /* Two share the room, so that the arrows stand under each other. */
  .from {
    flex: 1 1 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
