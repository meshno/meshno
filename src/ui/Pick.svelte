<script lang="ts">
  import { plan, texts } from '../app/plan.svelte';
  import { tick } from 'svelte';
  import { remote, pathText } from '../app/remote.svelte';
  import Bar from './Bar.svelte';
  import Stats from './Stats.svelte';
  import Working from './Working.svelte';
  import Foot from './Foot.svelte';
  import History from './History.svelte';
  import Messages from './Messages.svelte';

  // UI-72 to UI-74, MESH-20 to MESH-37, MESH-66, MESH-69.
  const t = texts.existing;
  const problem = $derived(remote.problem);
  const chosen = $derived(remote.contacts.find(({ key }) => key === remote.chosen) ?? null);
  const willFlood = $derived(chosen !== null && (remote.flood || chosen.path === 'unknown'));
  /** About how many commands a reading asks, for the bar; it never shows more than 90 % before the end. */
  const READS = 10;
  const answered = $derived(remote.log.filter(({ state }) => state === 'answered').length);

  // A repeater chosen anywhere, as by a press on the map (MAP-57), comes into view in the list,
  // centred if it can be, and the sheet is raised so that it is not hidden (UI-72).
  $effect(() => {
    if (remote.chosen === null) return;
    plan.isTall = true;
    const show = (): void => {
      const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
      document
        .querySelector('.list li.open')
        ?.scrollIntoView({ block: 'center', behavior: isStill ? 'auto' : 'smooth' });
    };
    void tick().then(show);
    // Again when a raised sheet has settled (its 0.3 s move changes what is in view).
    const settled = setTimeout(show, 400);
    return () => {
      clearTimeout(settled);
      plan.isTall = false;
    };
  });
</script>

{#if remote.phase === 'reading' || remote.phase === 'loggingIn'}
  <h1 tabindex="-1">{chosen?.name ?? ''}</h1>
  <div role="status" aria-live="polite">
    <h2>{remote.phase === 'loggingIn' ? t.loggingIn : t.reading}</h2>
    {#if remote.phase === 'loggingIn'}<p class="muted login"><Working /></p>{:else}<Stats
        log={remote.log}
        all={READS}
        isAbout
        isRunning={remote.question === null}
      />{/if}
  </div>
  <Bar
    label={remote.phase === 'loggingIn' ? t.loggingIn : t.reading}
    value={remote.phase === 'loggingIn' ? 0 : Math.min(answered / READS, 0.9)}
    step={1 / READS}
    isWaiting={remote.question === null}
  />
  {#if remote.question}
    <div class="question" role="alert">
      <p>{t.question(remote.question.command)}</p>
      <div class="buttons">
        <button
          class="filled"
          onclick={() => {
            remote.answer('again');
          }}
        >
          {t.askAgain}
        </button>
        <button
          onclick={() => {
            remote.answer('leave');
          }}
        >
          {remote.question.left === null ? t.giveUp : t.leaveUnknown(remote.question.left)}
        </button>
      </div>
    </div>
  {/if}
  <History log={remote.log} />
  <Foot
    back={t.stop}
    onback={() => {
      remote.stop();
    }}
  />
{:else if chosen && problem?.at === 'login'}
  <h1 tabindex="-1">{problem.why === 'guest' ? t.guest : t.unanswered(chosen.name)}</h1>
  {#if problem.why === 'guest'}
    <p>{t.guestAbout}</p>
  {:else}
    <p>{t.unansweredAbout}</p>
    <ul>
      {#each t.causes as cause (cause)}<li>{cause}</li>{/each}
    </ul>
  {/if}
  <div class="buttons">
    <button
      onclick={() => {
        remote.problem = null;
      }}
    >
      {t.anotherPassword}
    </button>
    {#if problem.why === 'unanswered'}
      <button
        class="filled"
        onclick={() => {
          void remote.logIn();
        }}
      >
        {t.tryAgain}
      </button>
    {/if}
  </div>
  <Foot
    back={t.backToList}
    onback={() => {
      void remote.backToList();
    }}
  />
{:else if chosen && problem?.at === 'read'}
  <h1 tabindex="-1">{chosen.name}</h1>
  <p class="warn" role="alert">
    {problem.why === 'refused' ? t.refused(problem.found) : t.silent(problem.command)}
  </p>
  <History log={remote.log} />
  {#if problem.why === 'silent'}
    <Foot
      back={t.backToList}
      onback={() => {
        void remote.backToList();
      }}
      next={t.tryAgain}
      onnext={() => {
        void remote.logIn();
      }}
    />
  {:else}
    <Foot
      back={t.backToList}
      onback={() => {
        void remote.backToList();
      }}
    />
  {/if}
{:else}
  <Messages />
  <h1 tabindex="-1">{t.pick}</h1>
  <input type="search" aria-label={t.filter} placeholder={t.filter} bind:value={remote.filter} />
  {#if problem?.at === 'contacts'}<p class="warn" role="alert">{t.contactsUnanswered}</p>{/if}
  <p class="muted small">{t.heard(remote.repeaters.length)}</p>
  {#if remote.repeaters.length === 0}
    <p>{remote.filter.trim() === '' ? t.none : t.noneFiltered}</p>
    <button
      onclick={() => {
        void remote.backToList();
      }}
    >
      {t.readAgain}
    </button>
  {/if}
  <ul class="list">
    {#each remote.repeaters as contact (contact.key)}
      {@const isOpen = contact.key === remote.chosen}
      <li class:open={isOpen}>
        <button
          class="row"
          aria-expanded={isOpen}
          aria-current={isOpen ? 'true' : undefined}
          onclick={() => {
            remote.choose(isOpen ? null : contact.key);
          }}
        >
          <span class="name">{contact.name}</span>
          <span class="muted">{t.ago(Math.max(0, remote.contactsAt - contact.heard))}</span>
          <small class="muted">{contact.at ? t.shares : t.sharesNot} · {pathText(contact)}</small>
        </button>
        {#if isOpen}
          <form
            onsubmit={(event) => {
              event.preventDefault();
              void remote.logIn();
            }}
          >
            <label for="admin">{t.password}</label>
            <input
              id="admin"
              type="password"
              autocomplete="current-password"
              bind:value={remote.password}
            />
            <p class="muted small">{t.passwordAbout}</p>
            <label class="tick">
              <input
                type="checkbox"
                checked={remote.remember}
                onchange={(event) => {
                  remote.setRemember(event.currentTarget.checked);
                }}
              />
              {t.remember}
            </label>
            {#if contact.path !== 'unknown'}
              <label class="tick">
                <input type="checkbox" bind:checked={remote.flood} />
                {t.flood}
              </label>
            {/if}
            {#if willFlood}<p class="muted small">{t.floods}</p>{/if}
            <button class="filled wide" type="submit">{t.logIn}</button>
          </form>
        {/if}
      </li>
    {/each}
  </ul>
  <Foot
    back={t.disconnect}
    onback={() => {
      void remote.disconnect();
    }}
  />
{/if}

<style>
  h2 {
    margin: 8px 0;
    font-size: 1rem;
    font-weight: 600;
  }
  .question {
    margin: 0 0 12px;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--paper);
  }
  .question p {
    margin: 0 0 8px;
  }
  .buttons {
    display: flex;
    gap: 10px;
    margin: 12px 0;
  }
  .buttons button {
    flex: 1;
  }
  .list {
    margin: 8px 0 0;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 12px;
    list-style: none;
    overflow: hidden;
  }
  .list li + li {
    border-top: 1px solid var(--line);
  }
  .list li.open {
    background: var(--soft);
  }
  .row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px 10px;
    width: 100%;
    padding: 11px 14px;
    border: 0;
    border-radius: 0;
    text-align: left;
  }
  .row small {
    grid-column: 1 / -1;
  }
  .name {
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
    font-size: 1rem;
    font-weight: 600;
  }
  form {
    padding: 0 14px 14px;
  }
  label {
    display: block;
    margin: 8px 0 4px;
    font-size: 0.875rem;
  }
  input[type='password'] {
    width: 100%;
    min-height: 44px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--field);
  }
  .tick {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .tick input {
    width: 20px;
    height: 20px;
  }
  .wide {
    width: 100%;
    margin-top: 12px;
  }
  .small {
    font-size: 0.8125rem;
  }
  .login {
    margin: 0 0 8px;
    min-height: 1.3rem;
  }
</style>
