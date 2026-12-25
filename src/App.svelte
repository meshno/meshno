<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { PAGES, plan, STEPS, texts, type Page, type Step, type Task } from './app/plan.svelte';
  import { story } from './app/story.svelte';
  import type { Place } from './domain/geo';
  import { describePlace } from './domain/names';
  import Logo from './ui/Logo.svelte';
  import { morph } from './ui/morph';
  import { held, settle, speedOf } from './ui/sheet';
  import Start from './ui/Start.svelte';

  // After the first paint (UI-28, MAP-70).
  const screens = import('./ui/screens');
  /** The link the page was opened with, read once the address's code has come (chapter 05). */
  const opened = location.hash.slice(1);
  let address = $state.raw<Awaited<typeof screens>['address'] | null>(null);
  void screens.then((loaded) => {
    address = loaded.address;
    void address.open(opened);
  });
  /** `Why regions`, `About` and `Countries`, cards over the map at `?p=`, which keep the plan (UI-23). */
  const pageOf = (search: string): Page | null => {
    const p = new URLSearchParams(search).get('p');
    // The earlier site's contact page is part of `About`.
    return PAGES.find((page) => page === (p === 'contact' ? 'about' : p)) ?? null;
  };
  plan.page = pageOf(location.search);

  /** Back to the configurator as it was, or to a task (UI-90); Back still finds the page. */
  function closePage(task?: Task): void {
    const url = new URL(location.href);
    url.searchParams.delete('p');
    history.pushState({ step: plan.step }, '', url);
    plan.page = null;
    if (!task) return;
    if (plan.step === 'start') {
      plan.task = task;
      plan.go(task === 'existing' ? 'connect' : 'find');
    } else plan.chooseTask(task);
  }

  /** A new repeater where the pin of `Countries` is (UI-93). */
  async function onstart(place: Place): Promise<void> {
    if (!plan.mayLeave('find')) return;
    closePage();
    plan.clear();
    plan.task = 'repeater';
    plan.go('find');
    if (await plan.put(place)) plan.go(plan.firstStep);
  }

  // The plan in the address, as it changes (LINK-11).
  $effect(() => {
    address?.write(address.text);
  });

  const t = texts.frame;
  /** How long the last screen stays while the start opens again, ms (the fold's own time). */
  const HOLD_MS = 600;
  const TASKS = [
    ['repeater', texts.start.new, texts.start.newAbout],
    ['existing', texts.start.existing, texts.start.existingAbout],
    ['companion', texts.start.companion, texts.start.companionAbout],
  ] as const;
  /** The start, with its introduction open and its choices big. */
  const isStart = $derived(plan.step === 'start' && !plan.page);
  /** A notice or a failure is said in the body, which stays open for it. */
  const isSaying = $derived(Boolean(address?.notice) || plan.failed);
  /** What was on the card as it went back to the start, held while the introduction opens again. */
  let isHeld = $state(false);

  function choose(task: Task): void {
    if (plan.step !== 'start') {
      plan.chooseTask(task);
      return;
    }
    plan.task = task;
    plan.go(task === 'existing' ? 'connect' : 'find');
  }
  const RAISED = 0.95;
  /** How far a finger moves before it is known whether it moves the sheet or what is in it, px. */
  const SLOP = 6;
  /** Room for the folded credit above a raised sheet (MAP-06). */
  const CREDIT = 34;
  const THEMES = ['system', 'light', 'dark'] as const;
  type Choice = (typeof THEMES)[number];

  let choice = $state<Choice>(storedTheme());
  let isDark = $state(false);
  let width = $state(0);
  let height = $state(0);
  let card = $state<HTMLElement>();
  let body = $state<HTMLElement>();
  /** A phone's sheet, raised (UI-03). */
  let isRaised = $state(false);
  /** Its height in px while a finger holds it. */
  let dragged = $state<number | null>(null);
  /** The card's height as drawn, px. */
  let cardHeight = $state(0);
  /** The start's sheet as high as what is in it, the last time it was. */
  let fitHeight = $state(0);

  const theme = $derived(choice === 'system' ? (isDark ? 'dark' : 'light') : choice);
  const isNarrow = $derived(width <= 720);
  /** Always raised: `About` is only read, and a phone on its side has no room for less. */
  const isFull = $derived(height < 500 || plan.page === 'about');
  /** The story of `Why regions`, whose card is small, as the map tells it (UI-90). */
  const isTold = $derived(plan.page === 'why' && story.isOn);
  /** Playing, it is a caption at the foot of the map, without the head. */
  const isMovie = $derived(isTold && story.isMovie);
  /** A task's first screen, where the map shows above a sheet as high as its content (UI-03). */
  const isFirst = $derived(
    !plan.isExploring && (isTold || ['start', 'find', 'connect'].includes(plan.step)),
  );
  /** How much of the window a phone's sheet takes (UI-03). */
  const resting = $derived(isFirst ? 0.8 : 0.56);
  const share = $derived(plan.isPicking ? 0.22 : isRaised || isFull ? RAISED : resting);
  /** The start's sheet is as high as what is in it, at most its share (as the earlier site's). */
  const fits = $derived(
    isNarrow && dragged === null && isFirst && !isRaised && !isFull && !plan.isPicking,
  );
  /** Where it rests, px. */
  const restHeight = $derived(
    isFirst && fitHeight > 0 ? Math.min(fitHeight, height * resting) : height * resting,
  );
  /** 640 px for the pages and a running repeater's review and update, 600 for sending, else 500 (UI-02). */
  const cardWidth = $derived(
    isMovie
      ? 720
      : isTold || plan.isExploring
        ? 440
        : plan.page || plan.step === 'review' || (plan.task === 'existing' && plan.step === 'send')
          ? 640
          : plan.step === 'send'
            ? 600
            : 500,
  );
  const free = $derived(
    isNarrow
      ? // A raised sheet covers the map for a while: what is brought into view is above a low one.
        { top: 0, right: 0, bottom: fits ? cardHeight : height * Math.min(share, 0.56), left: 0 }
      : isMovie
        ? { top: 0, right: 0, bottom: cardHeight + 40, left: 0 }
        : { top: 0, right: 0, bottom: 0, left: cardWidth + 40 },
  );
  $effect(() => {
    if (fits && cardHeight > 0) fitHeight = cardHeight;
  });
  /** What is settled so far (UI-04). */
  const settled = $derived.by(() => {
    const { location } = plan;
    if (!location || plan.task === 'existing') return null;
    return {
      place: describePlace(location, location.country.file.place.describe).join(', '),
      name: at > 1 ? (plan.name?.name ?? '') : '',
      regions: at > 2 ? texts.settled(plan.regions.length + plan.custom.length) : '',
    };
  });
  const steps = $derived<readonly (keyof typeof texts.steps)[]>(STEPS[plan.task]);
  const at = $derived(steps.findIndex((step) => step === plan.step));

  function storedTheme(): Choice {
    try {
      return THEMES.find((one) => one === localStorage.getItem('theme')) ?? 'system';
    } catch {
      return 'system';
    }
  }

  function nextTheme(): void {
    choice = THEMES[(THEMES.indexOf(choice) + 1) % THEMES.length] ?? 'system';
    try {
      localStorage.setItem('theme', choice);
    } catch {
      // Without storage it is kept for this visit.
    }
  }

  $effect(() => {
    document.documentElement.dataset.theme = theme;
  });

  // A new screen starts at its top, with the focus on its heading (UI-27).
  let before: Step = plan.step;
  $effect(() => {
    if (plan.isTall) isRaised = true;
  });
  // A page opens at its own height, and leaves the card under it as it was.
  let pageBefore = plan.page;
  let wasRaised = false;
  $effect(() => {
    if (plan.page === pageBefore) return;
    if (pageBefore === null) wasRaised = isRaised;
    pageBefore = plan.page;
    isRaised = plan.page === null && wasRaised;
  });
  $effect(() => {
    if (plan.step === before) return;
    const was = before;
    before = plan.step;
    if (plan.step === 'start') {
      isHeld = true;
      setTimeout(() => {
        isHeld = false;
      }, HOLD_MS);
    }
    // Where the map is the point, it has the room.
    isRaised = ['name', 'send', 'channels', 'pick'].includes(plan.step);
    void tick().then(() => {
      // Not scrolled by the focus: the sheet may still be small, after a pick on the map.
      card?.querySelector<HTMLElement>('h1:not([inert] h1)')?.focus({ preventScroll: true });
      body?.scrollTo(0, 0);
      // What is new fades in over the moving card (as the earlier site's); the start folds its own.
      const isFolded = plan.step === 'start' || was === 'start';
      if (!isFolded && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        for (const child of body?.children ?? []) {
          child.animate(
            [
              { opacity: 0, transform: 'translateY(6px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 260, easing: 'ease-out', fill: 'backwards' },
          );
        }
      }
    });
  });

  // A pick on the map ends with the map as the point; while it lasts, the low sheet shows its top.
  let wasPicking = false;
  $effect(() => {
    if (wasPicking && !plan.isPicking) isRaised = false;
    if (!wasPicking && plan.isPicking) body?.scrollTo(0, 0);
    wasPicking = plan.isPicking;
  });

  // A finger moves it from its head, or from what is in it where that would not scroll. Raised, the
  // same swipe goes on to scroll what is in it (UI-03).
  $effect(() => {
    const element = card;
    if (!element || !isNarrow || isFull || isMovie) return;
    let start: {
      x: number;
      y: number;
      height: number;
      isAtTop: boolean;
      isOnHead: boolean;
    } | null = null;
    let isMine: boolean | null = null;
    let points: { y: number; at: number }[] = [];
    const onstart = ({ touches, target, timeStamp }: TouchEvent): void => {
      const [touch] = touches;
      const isInDialog = target instanceof Element && target.closest('dialog') !== null;
      start = null;
      if (!touch || touches.length > 1 || plan.isPicking || isInDialog) return;
      start = {
        x: touch.clientX,
        y: touch.clientY,
        height: element.getBoundingClientRect().height,
        isAtTop: (body?.scrollTop ?? 0) <= 0,
        isOnHead: !(target instanceof Node && body?.contains(target)),
      };
      isMine = null;
      points = [{ y: touch.clientY, at: timeStamp }];
    };
    const onmove = (event: TouchEvent): void => {
      const [touch] = event.touches;
      if (!start || !touch) return;
      const [dx, dy] = [touch.clientX - start.x, touch.clientY - start.y];
      if (isMine === null) {
        if (Math.hypot(dx, dy) < SLOP) return;
        const isUpright = Math.abs(dy) > Math.abs(dx);
        isMine =
          isUpright && (start.isOnHead || (dy < 0 && !isRaised) || (dy > 0 && start.isAtTop));
      }
      if (!isMine) return;
      event.preventDefault();
      points = [...points.slice(-8), { y: touch.clientY, at: event.timeStamp }];
      const past = start.height - dy - height * RAISED;
      if (start.isOnHead) dragged = held(start.height - dy, restHeight, height * RAISED);
      else {
        dragged = held(Math.min(start.height - dy, height * RAISED), restHeight, height * RAISED);
        if (dy < 0) body?.scrollTo(0, Math.max(0, past));
      }
    };
    const onend = ({ timeStamp }: TouchEvent): void => {
      if (isMine && dragged !== null) {
        const heights = [restHeight, height * RAISED];
        const speed = speedOf(points, timeStamp);
        // Pushed up from what is in it, it is to be read, however short the push.
        const isPushed = !start?.isOnHead && dragged > (start?.height ?? 0) + SLOP && speed >= 0;
        isRaised = isPushed || settle(dragged, speed, heights) === heights[1];
      }
      dragged = null;
      start = null;
      isMine = null;
    };
    element.addEventListener('touchstart', onstart, { passive: true });
    element.addEventListener('touchmove', onmove, { passive: false });
    element.addEventListener('touchend', onend);
    element.addEventListener('touchcancel', onend);
    return () => {
      element.removeEventListener('touchstart', onstart);
      element.removeEventListener('touchmove', onmove);
      element.removeEventListener('touchend', onend);
      element.removeEventListener('touchcancel', onend);
    };
  });

  onMount(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)');
    isDark = dark.matches;
    const onchange = (): void => {
      isDark = dark.matches;
    };
    dark.addEventListener('change', onchange);
    history.replaceState({ step: plan.step, ...(plan.page && { page: plan.page }) }, '');
    return () => {
      dark.removeEventListener('change', onchange);
    };
  });
</script>

<svelte:window
  bind:innerWidth={width}
  bind:innerHeight={height}
  onpopstate={({ state }: PopStateEvent) => {
    // A link typed or followed in the page has no step: it is read as one (LINK-16).
    if (state === null) return;
    const { step = 'start', page: shown = null } = state as { step?: Step; page?: Page };
    plan.page = shown;
    if (!plan.mayLeave(step)) {
      history.pushState({ step: plan.step }, '');
    } else {
      plan.show(step);
    }
    // The entry gets the present plan (UI-21).
    address?.rewrite();
  }}
  onhashchange={() => {
    if (address?.isNew()) void address.open(location.hash.slice(1));
  }}
  onkeydown={({ key }) => {
    if (key === 'Escape') plan.isPicking = false;
  }}
/>

<main
  class:narrow={isNarrow}
  class:dragged={dragged !== null}
  class:fits
  class:movie={isMovie}
  style:height={!isNarrow || fits
    ? null
    : dragged === null
      ? `${String(share * 100)}dvh`
      : `${String(dragged)}px`}
  style:width={isNarrow ? null : `${String(cardWidth)}px`}
  bind:this={card}
  bind:offsetHeight={cardHeight}
  {@attach morph}
>
  <header class:start={isStart} class:gone={isMovie} inert={isMovie}>
    <div class="bar">
      <!-- The start has its own, with its picture. -->
      <button
        class="quiet name"
        class:gone={plan.step === 'start' && !plan.page}
        aria-label={t.startOver}
        onclick={() => {
          if (plan.page) closePage();
          plan.startOver();
        }}
      >
        <Logo /><span class:gone={isNarrow}>Mesh<b>NO</b></span>
      </button>
      <nav class="pages">
        <a
          href="?p=why"
          aria-current={plan.page === 'why' ? 'page' : undefined}
          onclick={(event) => {
            event.preventDefault();
            plan.openPage('why');
          }}
        >
          {texts.frame.why}
        </a>
        <a
          href="?p=countries"
          aria-current={plan.page === 'countries' ? 'page' : undefined}
          onclick={(event) => {
            event.preventDefault();
            plan.openPage('countries');
          }}
        >
          {texts.frame.countries}
        </a>
        <a
          href="?p=about"
          aria-current={plan.page === 'about' ? 'page' : undefined}
          onclick={(event) => {
            event.preventDefault();
            plan.openPage('about');
          }}
        >
          {texts.frame.about}
        </a>
      </nav>
      <button
        class="quiet theme"
        aria-label={t.theme[choice]}
        title={t.theme[choice]}
        onclick={nextTheme}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          {#if choice !== 'light'}<path d="M12 3a9 9 0 0 1 0 18Z" />{/if}
          {#if choice === 'dark'}<path d="M12 3a9 9 0 0 0 0 18Z" />{/if}
        </svg>
      </button>
    </div>
    <!-- The introduction folds away and its three choices become the switch (UI-20). -->
    <div class="intro" class:shut={!isStart} inert={!isStart} aria-hidden={!isStart}>
      <div><Start /></div>
    </div>
    {#if !plan.page && (isStart || plan.step === 'find' || plan.step === 'channels' || plan.step === 'connect')}
      <div class="tasks" class:big={isStart} role="group" aria-label={t.tasks}>
        {#each TASKS as [task, name, about] (task)}
          <button
            class:soft={isStart}
            aria-pressed={isStart ? undefined : plan.task === task}
            onclick={() => {
              choose(task);
            }}
          >
            <span data-l={name}>{name}</span><small aria-hidden="true">{about}</small>
          </button>
        {/each}
      </div>
    {/if}
    {#if !plan.page && at >= 0 && plan.step !== 'connect'}
      <ol>
        {#each steps as step, i (step)}
          <li aria-current={i === at ? 'step' : undefined} class:done={i < at}>
            <button
              disabled={i > at}
              onclick={() => {
                plan.go(step);
              }}
            >
              {i < at ? '✓ ' : ''}{texts.steps[step]}
            </button>
          </li>
        {/each}
      </ol>
      {#if plan.task === 'existing'}
        {#await screens then { Connected }}<Connected />{/await}
      {/if}
      {#if settled}
        <p class="settled">
          {settled.place}
          {#if settled.name}<code>{settled.name}</code>{/if}
          {#if settled.regions}<span>{settled.regions}</span>{/if}
        </p>
      {/if}
    {/if}
  </header>
  <!-- Not scrolled by touch until the sheet is raised: a swipe raises it first (UI-03). -->
  <div
    class="fold"
    class:shut={isStart && !isSaying}
    inert={isStart && !isSaying}
    aria-hidden={isStart && !isSaying}
  >
    <div class="body" class:still={isNarrow && !isRaised && !isFull} bind:this={body}>
      {#if plan.failed}
        <p class="warn" role="alert">
          {t.failed}
          <button
            class="small"
            onclick={() => {
              void plan.load();
            }}
          >
            {t.retry}
          </button>
        </p>
      {/if}
      {#await screens then { LinkNotice }}
        {#if address?.notice}<LinkNotice notice={address.notice} />{/if}
      {/await}
      {#if plan.page}
        {#await screens}
          <p class="wait" role="status">{t.loading}</p>
        {:then { Why, About, Countries }}
          {@const leave = (): void => {
            closePage();
          }}
          {#if plan.page === 'why'}<Why onclose={closePage} />
          {:else if plan.page === 'countries'}<Countries onclose={closePage} {onstart} />
          {:else}<About onclose={leave} />{/if}
        {/await}
      {:else if address?.opening && !address.notice}<p class="wait" role="status">{t.loading}</p>
      {:else if plan.step === 'start'}
        {#if isHeld}{#await screens then { Find }}<Find />{/await}{/if}
      {:else}
        {#await screens}
          <p class="wait" role="status">{t.loading}</p>
        {:then { Find, Place, Name, Regions, Send, Channels, Connect, Pick, Review, MeshRun }}
          {#if plan.step === 'connect'}<Connect />
          {:else if plan.step === 'pick'}<Pick />
          {:else if plan.step === 'review'}<Review />
          {:else if plan.step === 'send' && plan.task === 'existing'}<MeshRun />
          {:else if plan.step === 'find' || !plan.place}
            <!-- Each task starts its own search, with nothing typed for another (UI-20). -->
            {#key plan.task}<Find />{/key}
          {:else if !plan.location}<p class="wait" role="status">{t.loading}</p>
          {:else if plan.step === 'place'}<Place />
          {:else if plan.step === 'name'}<Name />
          {:else if plan.step === 'regions'}<Regions />
          {:else if plan.step === 'channels'}<Channels />
          {:else}<Send />{/if}
        {:catch}
          <p class="warn" role="alert">{t.failed}</p>
        {/await}
      {/if}
    </div>
  </div>
</main>
<aside>
  {#await screens then { MapView }}<MapView
      {theme}
      {free}
      below={isNarrow ? (fits ? cardHeight : Math.min(height * share, height - CREDIT)) : 0}
      isCrowded={isNarrow && share > 0.9}
    />{:catch}<span></span>{/await}
</aside>

<style>
  aside {
    position: fixed;
    inset: 0;
    z-index: 0;
  }
  main {
    position: fixed;
    z-index: 1;
    top: 20px;
    left: 20px;
    display: flex;
    flex-direction: column;
    --pad: 22px;
    max-height: calc(100dvh - 40px);
    /* Not hidden: that lets focus scroll the head away. */
    overflow: clip;
    border-radius: 18px;
    background: var(--glass);
    backdrop-filter: blur(40px) saturate(1.6);
    box-shadow: 0 12px 40px var(--glass-shadow);
  }
  /* Its edge, over what scrolls in it (UI-11). */
  main::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow:
      inset 0 0 0 1px var(--glass-edge),
      inset 0 1px 0 var(--glass-top);
    pointer-events: none;
  }
  main.narrow {
    --pad: 16px;
    inset: auto 0 0;
    width: 100%;
    max-height: none;
    border-radius: 22px 22px 0 0;
    box-shadow: 0 -6px 30px var(--glass-shadow);
  }
  @media (prefers-reduced-motion: no-preference) {
    /* Settling as iOS's sheets do; while a finger holds it, it follows at once. */
    main.narrow:not(.dragged) {
      transition: height 0.3s var(--ease);
    }
    main:not(.narrow) {
      transition: width 0.3s var(--ease);
    }
    /* The step badges come in with the card's new content, not before it. */
    header > ol {
      animation: show 0.26s var(--ease) both;
    }
  }
  main.movie:not(.narrow) {
    inset: auto auto 24px 50%;
    max-width: calc(100vw - 40px);
    transform: translateX(-50%);
  }
  main.movie > header {
    display: none;
  }
  main.fits {
    max-height: 80dvh;
  }
  header {
    flex: none;
  }
  /* The introduction is as tall as it is; where the card is lower, it scrolls. */
  header.start {
    flex: 0 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  header:has(ol, .tasks) {
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
  }
  .narrow header:has(ol, .tasks) {
    padding-bottom: 8px;
  }
  /* What is under the bar sits in the body's columns. */
  header > :not(.bar) {
    margin-inline: var(--pad);
  }
  .body.still {
    touch-action: none;
  }
  /* A swipe on it moves the sheet, not the page. */
  .narrow header {
    touch-action: none;
  }
  .name span.gone {
    display: none;
  }
  @media (max-height: 499px) {
    .narrow header.start {
      touch-action: pan-y;
    }
    .settled {
      display: none;
    }
  }
  /* The body folds open under the introduction as that folds away, and back (UI-20): by its row,
     as the earlier site's. */
  .fold {
    display: grid;
    grid-template-rows: 1fr;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  .fold > .body {
    min-height: 0;
  }
  .fold.shut > .body {
    padding-top: 0;
    transform: translateY(10px);
  }
  .fold.shut {
    grid-template-rows: 0fr;
    opacity: 0;
  }
  .intro {
    display: grid;
    grid-template-rows: 1fr;
    margin-bottom: 0;
  }
  .intro > div {
    min-height: 0;
    padding-top: 14px;
    overflow: hidden;
  }
  .narrow .intro > div {
    padding-top: 12px;
  }
  .intro.shut > div {
    padding-top: 0;
  }
  .intro.shut {
    grid-template-rows: 0fr;
    opacity: 0;
    transform: translateY(-12px);
    visibility: hidden;
  }
  @media (prefers-reduced-motion: no-preference) {
    .intro {
      transition:
        grid-template-rows 0.45s var(--ease),
        opacity 0.35s ease 0.2s,
        transform 0.45s var(--ease) 0.15s,
        margin 0.45s var(--ease);
    }
    .intro > div {
      transition: padding 0.45s var(--ease);
    }
    .intro.shut > div {
      transition: padding 0.55s var(--ease) 0.1s;
    }
    .intro.shut {
      transition:
        opacity 0.2s ease,
        transform 0.3s ease,
        grid-template-rows 0.55s var(--ease) 0.1s,
        margin 0.55s var(--ease) 0.1s,
        visibility 0s 0.65s;
    }
    .fold > .body {
      transition:
        padding 0.55s var(--ease) 0.1s,
        transform 0.5s var(--ease) 0.35s;
    }
    .fold.shut > .body {
      transition: padding 0.45s var(--ease);
    }
    .fold {
      transition:
        grid-template-rows 0.55s var(--ease) 0.1s,
        opacity 0.4s ease 0.35s;
    }
    .fold.shut {
      transition:
        opacity 0.15s ease,
        grid-template-rows 0.45s var(--ease);
    }
  }
  .body {
    position: relative;
    flex: 1;
    /* So that the foot stays at the bottom of a sheet taller than what is in it. */
    display: flex;
    flex-direction: column;
    overflow: auto;
    overscroll-behavior: contain;
    padding: 16px var(--pad) 0;
  }
  .body {
    padding-top: 14px;
  }
  .narrow .body {
    padding-top: 12px;
  }
  .body > :global(*) {
    flex-shrink: 0;
  }
  /* Not a dialog, which the browser centres by its margins. */
  .body > :global(:last-child:not(.foot, dialog)) {
    margin-bottom: 20px;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 12px 14px 8px 16px;
  }
  .narrow .bar {
    padding: 8px 10px 4px 12px;
  }
  .pages {
    display: flex;
    gap: 2px;
    margin-left: auto;
    font-size: 0.875rem;
  }
  .narrow .pages {
    font-size: 0.8125rem;
  }
  .pages a {
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 8px;
    border-radius: 10px;
    color: var(--muted);
    text-decoration: none;
  }
  .narrow .pages a {
    padding: 0 6px;
  }
  .pages a:hover {
    color: var(--ink);
  }
  .pages a[aria-current='page'] {
    color: var(--ink);
    background: var(--sunk);
  }
  .name {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 44px;
    padding: 0 6px;
    border: 0;
    border-radius: 10px;
    font-weight: 600;
    font-size: 18px;
    letter-spacing: -0.09px;
  }
  .name :global(svg) {
    width: 26px;
    height: 26px;
  }
  /* Faded in once a task is chosen, after the introduction has folded (as the earlier site's). */
  .name {
    transition:
      opacity 0.35s ease 0.2s,
      transform 0.45s var(--ease) 0.2s,
      visibility 0s 0.2s;
  }
  .name.gone {
    visibility: hidden;
    opacity: 0;
    transform: translateY(6px);
    transition-delay: 0s;
  }
  @media (prefers-reduced-motion: reduce) {
    .name {
      transition: none;
    }
  }
  .name b {
    color: var(--accent);
    font-weight: 600;
  }
  /* The earlier site's language buttons ended where it does, and 11px from its links. */
  .theme {
    width: 36px;
    min-height: 36px;
    margin: 0 1.8px 0 7px;
    padding: 0;
    display: grid;
    place-items: center;
    border-radius: 9px;
    background: var(--sunk);
  }
  .narrow .theme {
    margin-right: 2.5px;
  }
  .theme svg {
    width: 20px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.8;
  }
  .theme path {
    fill: currentcolor;
  }
  header > .tasks {
    display: flex;
    margin-top: 14px;
    padding: 3px;
    border-radius: 10px;
    background: var(--sunk);
  }
  .narrow .tasks {
    margin-top: 12px;
  }
  /* At the start the same three are big and tinted, and say more. */
  header > .tasks.big {
    gap: 8px;
    margin-top: 16px;
    padding: 0;
    border-radius: 14px;
    background: transparent;
  }
  header:has(.tasks.big) {
    padding-bottom: 20px;
    border-bottom-color: transparent;
  }
  .tasks button {
    flex: 1 1 auto;
    min-height: 40px;
    padding: 0 6px;
    border: 0;
    border-radius: 8px;
    font-size: 0.875rem;
  }
  /* The start's buttons say more, and these are as wide as they: unseen (and hidden from readers
     of the screen, so that its text is not read twice), so as not to shift. */
  .tasks small {
    display: block;
    max-height: 0;
    overflow: hidden;
    visibility: hidden;
    opacity: 0;
    font-size: 12.5px;
    font-weight: 400;
  }
  header > .tasks.big small {
    max-height: 3em;
    margin-top: 1px;
    visibility: visible;
    opacity: 1;
    color: var(--muted);
    white-space: normal;
  }
  header > .tasks.big button {
    min-height: 0;
    padding-block: 10px;
    border-radius: 10px;
    line-height: 1.2;
  }
  main:not(.narrow) header > .tasks.big button {
    font-size: 0.9375rem;
  }
  /* Wide enough for the label when it is chosen, so that choosing does not move the rest. */
  .tasks span::after {
    content: attr(data-l);
    display: block;
    height: 0;
    overflow: hidden;
    visibility: hidden;
    font-weight: 600;
  }
  .tasks small::first-letter {
    text-transform: uppercase;
  }
  .narrow .tasks button {
    padding: 0 5px;
    font-size: 0.84375rem;
  }
  .narrow .tasks small {
    font-size: 12px;
  }
  /* One line from a phone's width up; narrower, a name wraps rather than being cut off (UI-98). */
  @media (min-width: 360px) {
    .tasks button {
      white-space: nowrap;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .tasks {
      transition:
        gap 0.55s var(--ease),
        margin 0.55s var(--ease),
        padding 0.55s var(--ease),
        border-radius 0.55s var(--ease),
        background-color 0.45s;
    }
    .tasks button {
      transition: all 0.55s var(--ease);
    }
    .tasks small {
      transition: all 0.45s var(--ease);
    }
    header {
      transition: border-color 0.4s;
    }
  }
  .tasks [aria-pressed='true'] {
    font-weight: 600;
    background: var(--raised);
    box-shadow: 0 1px 3px rgb(0 0 0 / 18%);
  }
  ol {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 0;
    list-style: none;
    margin-block: 0;
    padding: 0;
  }
  li {
    display: flex;
    align-items: center;
  }
  li:not(:last-child)::after {
    content: '';
    width: 8px;
    height: 1.5px;
    margin: 0 2px;
    background: var(--line);
  }
  .narrow li:not(:last-child)::after {
    width: 5px;
    margin: 0 1px;
  }
  li button {
    min-height: 30px;
    padding: 0 11px;
    border: 0;
    border-radius: 999px;
    font-size: 13px;
    background: var(--sunk);
  }
  .narrow li button {
    padding: 0 9px;
  }
  .done button {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    font-weight: 600;
  }
  [aria-current] button {
    color: var(--on-accent);
    background: var(--accent);
    font-weight: 600;
  }
  .settled {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    margin: 8px 0 0;
    color: var(--muted);
    font-size: 0.8125rem;
  }
  @media (prefers-reduced-transparency: reduce) {
    main {
      background: var(--paper);
    }
  }
</style>
