<script lang="ts">
  import { untrack } from 'svelte';
  import { loader, plan, sayPlace, texts } from '../app/plan.svelte';
  import { remote } from '../app/remote.svelte';
  import { pathTexts } from '../text/path';
  import { contactsByHash } from '../domain/companion';
  import { boundsOfPlaces, featuresOf, labelOf, stopsOf, type Stop } from '../map/path';
  import { boundsOf, oneOf, reachOf, shapesOf, towardsOf, type Shapes } from '../map/shapes';
  import type { Simulation } from '../app/simulated.svelte';
  import { atlas } from '../app/atlas.svelte';
  import { story } from '../app/story.svelte';
  import { carriedAround, mosaicOf, stackOf } from '../map/mosaic';
  import type { Teller } from '../app/teller';
  import MessageLog from './MessageLog.svelte';
  import type { Bounds, Free, Pickable, RegionMap, Theme } from '../map/map';

  interface Props {
    theme: Theme;
    /** What lies over the map (MAP-64). */
    free: Free;
    /** How high the sheet is, for the credit (MAP-06). */
    below: number;
    /** A raised sheet leaves a strip of map: the credit stays folded in it. */
    isCrowded: boolean;
  }
  const { theme, free, below, isCrowded }: Props = $props();
  const t = texts.frame;
  /** What lies over the map now. Read so, a change of it alone moves nothing (MAP-64). */
  const room = (): Free => untrack(() => free);

  const NOTHING: Shapes = { type: 'FeatureCollection', features: [] };
  /** How long a flood's ring spreads, the longest a packet takes out, and its answer back, ms. */
  const FLOOD_MS = 1800;
  const OUT_MS = 3000;
  const BACK_MS = 900;
  /** Of the simulated mesh's log, with its margin, px. */
  const LOG_WIDTH = 422;

  let container = $state<HTMLElement>();
  let map = $state.raw<RegionMap | null>(null);
  let cannot = $state(false);
  let hasBackground = $state(true);
  /** A place put on the map, in words (MAP-76). */
  let said = $state('');

  /** Only where they are the point: elsewhere the map shows the place alone (MAP-30). */
  const shapes = $derived(
    plan.step === 'regions' || plan.isListing
      ? shapesOf(plan.regions, plan.site, plan.limits, plan.everywhere)
      : null,
  );
  const canPut = $derived(plan.isPicking);

  /** A repeater over the mesh: picked, or logged in to and read (chapter 07). */
  const isMesh = $derived(plan.task === 'existing' && remote.isConnected);
  const contact = $derived(
    !isMesh
      ? null
      : (remote.repeater ?? remote.contacts.find(({ key }) => key === remote.chosen) ?? null),
  );
  /** The companion, and once one is chosen the path to it; nothing else of the mesh (MAP-58). */
  const stops = $derived.by((): Stop[] => {
    if (!isMesh) return [];
    if (!contact) return remote.companionAt ? [{ kind: 'companion', at: remote.companionAt }] : [];
    return stopsOf({
      companionAt: remote.companionAt,
      repeater: contact,
      contacts: remote.contacts,
      place: plan.place,
    });
  });
  /** While one is picked, those that share a position (MAP-56, MAP-57). */
  const picks = $derived.by((): Pickable => {
    const isPicking = isMesh && plan.step === 'pick' && remote.chosen === null;
    return {
      type: 'FeatureCollection',
      features: (isPicking ? remote.repeaters : []).flatMap(({ key, name, at }) =>
        at
          ? [
              {
                type: 'Feature' as const,
                properties: { key, name },
                geometry: {
                  type: 'Point' as const,
                  coordinates: [at.lon, at.lat] as [number, number],
                },
              },
            ]
          : [],
      ),
    };
  });

  /** All supported countries, or that of the reader's language (MAP-63). */
  async function firstView(): Promise<Bounds> {
    const language = navigator.language.slice(0, 2);
    const files = await Promise.all(loader.index.map(({ id }) => loader.file(id)));
    const [file, ...others] = files.filter(({ languages }) => languages[0] === language);
    if (file && others.length === 0) return file.map.view;
    // Each country's own first view, not its whole box: Norway's reaches Svalbard.
    return union(files.map(({ map }) => map.view));
  }

  function allCountries(): Bounds {
    return union(loader.index.map(({ box }) => box));
  }

  const boxAt = ({ lat, lon }: { lat: number; lon: number }): Bounds => [lon, lat, lon, lat];

  function union(boxes: Bounds[]): Bounds {
    return [
      Math.min(...boxes.map(([west]) => west)),
      Math.min(...boxes.map(([, south]) => south)),
      Math.max(...boxes.map(([, , east]) => east)),
      Math.max(...boxes.map(([, , , north]) => north)),
    ];
  }

  $effect(() => {
    const element = container;
    if (!element) return;
    let made: RegionMap | null = null;
    let isGone = (): boolean => false;
    void (async () => {
      try {
        const [{ RegionMap: Maker }, view] = await Promise.all([import('../map/map'), firstView()]);
        if (isGone()) return;
        made = await Maker.make(element, {
          theme,
          language: document.documentElement.lang,
          view,
          free,
          events: {
            press: (place) => void (plan.isExploring ? pin(place) : put(place)),
            moved: (place) => void (plan.isExploring ? pin(place) : put(place)),
            dragged: (place) => {
              if (plan.isExploring) atlas.drag(place);
            },
            background: (isThere) => {
              hasBackground = isThere;
            },
            repeater: (index) => {
              if (!story.isOn) simulation?.press(index);
            },
            pick: (key) => {
              remote.choose(key);
            },
          },
        });
        if (isGone()) made.remove();
        else map = made;
      } catch (error) {
        cannot = true;
        reportError(error);
      }
    })();
    return () => {
      isGone = () => true;
      made?.remove();
    };
  });

  /** A point, as an airport is, is shown with the place it is nearest to, not alone and close up. */
  function withPlace([west, south, east, north]: Bounds): Bounds {
    const { place } = plan;
    if (!place || west !== east || south !== north) return [west, south, east, north];
    return [
      Math.min(west, place.lon),
      Math.min(south, place.lat),
      Math.max(east, place.lon),
      Math.max(north, place.lat),
    ];
  }

  async function pin(place: { lat: number; lon: number }): Promise<void> {
    try {
      await atlas.put(place);
    } catch (error) {
      reportError(error);
    }
  }

  async function put(place: { lat: number; lon: number }): Promise<void> {
    said = '';
    if (await plan.put(place)) {
      if (plan.location) said = texts.find.put(sayPlace(plan.location));
      // A place moved on a later screen stays there (UI-42).
      if (plan.step === 'find') plan.go(plan.firstStep);
    } else {
      // A refused one is not put: the pin goes back (MAP-24).
      map?.setPlace(plan.place, canPut);
    }
  }

  $effect(() => {
    void map?.setTheme(theme);
  });
  $effect(() => {
    map?.showPath(
      featuresOf(stops, (stop) => labelOf(stop, pathTexts)),
      contact?.key ?? null,
    );
  });
  $effect(() => {
    map?.showPicks(picks);
  });
  /**
   * Each thing on the air as it happens, along what is drawn of the path: a sending direct goes out
   * in a quarter of the time the companion gives it, so it is never under way when its answer
   * comes; an answer comes back; a flood spreads; one unanswered stops (MAP-54, MAP-91, MAP-92).
   */
  let moved = 0;
  $effect(() => {
    const fresh = remote.air.filter(({ id }) => id > moved);
    if (!map || fresh.length === 0) return;
    moved = fresh.at(-1)?.id ?? moved;
    const line = stops.flatMap(({ at }) => (at ? [[at.lon, at.lat] as [number, number]] : []));
    for (const { air } of fresh) {
      if (air.kind === 'unanswered' || air.kind === 'ended') map.move({ kind: 'stop' });
      else if (air.kind === 'out' && air.isFlood && line[0])
        map.move({ kind: 'flood', at: line[0], ms: FLOOD_MS });
      else if (air.kind === 'out' && line.length > 1)
        map.move({ kind: 'out', line, ms: Math.min(air.expected / 4, OUT_MS) });
      else if (air.kind === 'back' && line.length > 1)
        map.move({ kind: 'back', line, ms: BACK_MS });
      else if (air.kind === 'passedOn') {
        // Only where one contact alone has the hash, and a position (MAP-51, MAP-93).
        const [only, ...others] = contactsByHash(air.hash, remote.contacts);
        if (only?.at && others.length === 0)
          map.move({ kind: 'blink', at: [only.at.lon, only.at.lat], ms: BACK_MS });
      }
    }
  });

  // The view follows what is drawn of the mesh, when that changes: not as things move (MAP-98).
  let followed = '';
  $effect(() => {
    const places =
      picks.features.length > 0
        ? picks.features.map(
            ({
              geometry: {
                coordinates: [lon, lat],
              },
            }) => ({ lat, lon }),
          )
        : [...stops.flatMap(({ at }) => (at ? [at] : []))];
    const key = JSON.stringify(places);
    if (!map || key === followed) return;
    followed = key;
    const bounds = boundsOfPlaces(places);
    if (bounds) map.bringIntoView(bounds, room(), 13);
  });

  $effect(() => {
    if (plan.isExploring) map?.setPlace(atlas.pin, true);
    else map?.setPlace(plan.place, canPut);
  });
  $effect(() => {
    map?.light(oneOf((plan.isExploring ? null : shapes) ?? NOTHING, plan.chosen));
  });

  // What every country that has it is drawn for needs them all.
  $effect(() => {
    const name = plan.chosen;
    const region = plan.regions.find((one) => one.name === name);
    if (region?.level === 'always') void plan.loadEverywhere();
  });

  // Lighting a region frames it; unlighting the last, or leaving the screen, eases back to the view
  // it had before the first was lit (MAP-30).
  let viewBefore: ReturnType<RegionMap['view']> | null = null;
  $effect(() => {
    const isLit = shapes !== null && plan.chosen !== null;
    if (!map) return;
    if (isLit && !viewBefore) viewBefore = map.view();
    else if (!isLit && viewBefore) {
      map.back(viewBefore);
      viewBefore = null;
    }
  });

  /** What is free beside the log too, where it is shown. */
  function besideLog(): Free {
    const { right, ...rest } = room();
    const log = matchMedia('(min-width: 1001px)').matches ? LOG_WIDTH : 0;
    return { ...rest, right: right + log };
  }

  // A message's region, or a direct one's path, is framed as any region is, and let go the view goes back (MAP-100).
  let meshView: ReturnType<RegionMap['view']> | null = null;
  $effect(() => {
    if (!map || !simulation || story.isOn) {
      meshView = null;
      return;
    }
    const bounds = simulation.frame;
    if (bounds) {
      meshView ??= map.view();
      // A country is seen in the whole mesh already: never further out than that.
      if (map.zoomFor(bounds, besideLog()) > meshView.zoom)
        map.bringIntoView(bounds, besideLog(), 11);
      else map.back(meshView);
    } else if (meshView) {
      map.back(meshView);
      meshView = null;
    }
  });

  // The story, a step at a time, when the page alone moves the map; then the mesh by itself (UI-90).
  let teller = $state.raw<Teller | null>(null);
  $effect(() => {
    const [shown, told, mesh] = [map, teller, simulation];
    const { isOn, step } = story;
    if (!shown || !mesh) return;
    untrack(() => {
      shown.hold(isOn);
      if (isOn) {
        told?.show(step);
        return;
      }
      told?.stop();
      mesh.letRun();
      // The log lies over the sea and land east of it: half of it is room enough.
      const { right, ...rest } = besideLog();
      shown.bringIntoView(mesh.bounds, { ...rest, right: (right + room().right) / 2 });
    });
  });

  $effect(() => {
    if (simulation) simulation.isPaused = story.isOn && story.isPaused;
  });

  // The card grows and shrinks from step to step: what is told of stays in the free part.
  $effect(() => {
    const { bottom, left } = free;
    const told = story.isOn ? teller : null;
    if (!told || bottom + left === 0) return;
    const later = setTimeout(() => {
      told.lookAgain();
    }, 350);
    return () => {
      clearTimeout(later);
    };
  });

  // The simulated mesh, on `Why regions` alone, framed as it comes; then the view there was before.
  let simulation = $state.raw<Simulation | null>(null);
  $effect(() => {
    const shown = map;
    if (!shown || plan.page !== 'why') return;
    let isOver = (): boolean => false;
    let made: Simulation | null = null;
    let before: ReturnType<RegionMap['view']> | null = null;
    void (async () => {
      const { Simulation: Maker } = await import('../app/simulated.svelte');
      if (isOver()) return;
      const ready = await Maker.make(shown);
      if (isOver()) {
        ready.stop();
        return;
      }
      made = ready;
      const { Teller } = await import('../app/teller');
      const told = await Teller.make(ready, shown, room);
      if (isOver()) return;
      before = shown.view();
      teller = told;
      if (!told) story.isOn = false;
      simulation = ready;
      // With reduced motion it stands still (MAP-61).
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) ready.start();
    })().catch(reportError);
    return () => {
      isOver = () => true;
      teller?.stop();
      simulation = null;
      teller = null;
      made?.stop();
      shown.hold(false);
      story.reset();
      if (before) shown.back(before);
    };
  });

  // What a repeater at the pin gets: drawn anew only when that changes, not at each step of a drag.
  const names = $derived(atlas.given.map(({ name }) => name).join(' '));
  /** A country's own region, or one that all have, when it stands out. */
  const wide = $derived(atlas.picked?.zone === null ? atlas.picked : null);
  const stack = $derived.by(() => {
    if (names === '') return null;
    const [chosen, everywhere] = [wide?.name ?? null, plan.everywhere];
    return untrack(() => atlas.pinSite && stackOf(atlas.given, atlas.pinSite, chosen, everywhere));
  });

  // A country's regions of one level, the country in view; then the view there was before (MAP-102).
  const mosaic = $derived.by(() => {
    const { site, country, level, regions } = atlas;
    if (!plan.isExploring || !site || !country || !level) return null;
    if (atlas.pin) return stack;
    return mosaicOf(regions, country, level, site);
  });
  $effect(() => {
    map?.showMosaic(mosaic);
  });
  $effect(() => {
    const shown = map;
    if (!shown || !plan.isExploring) return;
    const before = shown.view();
    return () => {
      shown.back(before);
    };
  });
  /** Of a country what is seen first, as its sea and far islands would show half the globe. */
  function viewOf({ region, country, site }: NonNullable<typeof tile>): Bounds | null {
    if (region.zone) return boundsOf(shapesOf([region], site));
    if (region.level === 'country') return country.file.map.view;
    return plan.hasEverywhere ? union(plan.everywhere.map(({ file }) => file.map.view)) : null;
  }
  $effect(() => {
    if (wide?.level === 'always') void plan.loadEverywhere();
  });
  // Put where the map does not look, by the search, it is brought into view.
  $effect(() => {
    if (map && atlas.placed) map.keepInView(atlas.placed, room());
  });
  // One that is chosen with where else it is carried, all of it in view; else the country (MAP-103),
  // or the areas at the pin (MAP-104).
  const isPinned = $derived(atlas.pin !== null);
  const tile = $derived.by(() => {
    if (!plan.isExploring || (isPinned && names === '')) return null;
    const name = atlas.chosen;
    const [region, from] = isPinned
      ? untrack(() => [atlas.picked, atlas.pinSite] as const)
      : [atlas.regions.find((one) => one.name === name), atlas.site];
    const country = from?.countries.find(({ file }) => file.id === region?.country);
    return region && from && country ? { region, country, site: from } : null;
  });
  $effect(() => {
    const { country } = atlas;
    if (!map || !country || !plan.isExploring) {
      map?.showTile(null, null);
      return;
    }
    const around = tile && carriedAround(tile.region, tile.country, tile.site);
    map.showTile(tile?.region.name ?? null, around);
    const own = tile && viewOf(tile);
    const rim = around && boundsOf(around);
    const at = untrack(() => atlas.pin);
    if (own) {
      const all = [own, ...(rim ? [rim] : []), ...(at ? [boxAt(at)] : [])];
      map.bringIntoView(union(all), room(), 11);
    } else if (at && !tile) {
      const bounds = untrack(() => {
        const { given, location, pinSite } = atlas;
        const level = location?.country.file.place.level;
        const home = given.filter((one) => one.level === level && one.why.kind === 'inside');
        return pinSite && boundsOf(shapesOf(home, pinSite));
      });
      map.bringIntoView(union([boxAt(at), ...(bounds ? [bounds] : [])]), room(), 11);
    } else if (!isPinned) map.bringIntoView(country.file.map.view, room());
  });

  // The place, when it was not put by hand (MAP-23); a chosen region, all of it (MAP-32).
  let shown = $state.raw<object | null>(null);
  $effect(() => {
    const { place, step } = plan;
    if (!map || !place || step === 'start' || place === shown) return;
    shown = place;
    // Over the mesh, the view follows the path instead (MAP-98), unless the place was moved from
    // where the repeater says it is (MESH-76).
    const read = remote.read?.standing.place ?? contact?.at;
    const isMoved = !!read && (read.lat !== place.lat || read.lon !== place.lon);
    if (!plan.wasPutByHand && (!isMesh || isMoved)) map.goTo(place, room());
  });
  // One put by hand stays where it was put, unless the card now lies over it.
  $effect(() => {
    const { place, isPicking, wasPutByHand } = plan;
    if (map && place && wasPutByHand && !isPicking) map.keepInView(place, room());
  });
  $effect(() => {
    const { chosen, hasEverywhere } = plan;
    if (!map || chosen === null || !shapes) return;
    // One that all countries share is brought into view once they are all there: one move.
    const isShared = plan.regions.some(({ name, level }) => name === chosen && level === 'always');
    if (isShared && !hasEverywhere) return;
    const bounds = boundsOf(oneOf(shapes, chosen));
    if (bounds) map.bringIntoView(withPlace(bounds), room());
  });

  // The companion's channels: the view takes in the regions of the place's own level, the home
  // area and those beside it, without drawing them (MAP-39). Once for the place.
  let framed: object | null = null;
  $effect(() => {
    const { place, step, regions, site, limits, everywhere } = plan;
    if (!map || !place || step !== 'channels' || regions.length === 0 || place === framed) return;
    framed = place;
    const levels = new Map(site.countries.map(({ file }) => [file.id, file.place.level]));
    const near = regions.filter(({ country, level }) => levels.get(country) === level);
    const bounds = boundsOf(shapesOf(near, site, limits, everywhere));
    if (bounds) map.bringIntoView(withPlace(bounds), room(), 13);
  });

  $effect(() => {
    map?.setFree(free);
  });

  /** A refused place, while it is the one said, and the nearest country's edge from it (MAP-24). */
  const refused = $derived(
    plan.isRefused && (!plan.place || plan.step === 'find') ? plan.refusedAt : null,
  );
  const nearest = $derived(refused ? plan.nearestEdge : null);
  $effect(() => {
    const { reach, place, step } = plan;
    map?.showGuide(
      reach !== null && place && step === 'regions'
        ? reachOf([place.lon, place.lat], reach)
        : refused && nearest
          ? towardsOf([refused.lon, refused.lat], nearest)
          : NOTHING,
    );
  });

  // A reach is seen whole as it changes, around the place (MAP-36).
  $effect(() => {
    const { reach, place, step } = plan;
    if (!map || reach === null || reach <= 0 || !place || step !== 'regions') return;
    const bounds = boundsOf(reachOf([place.lon, place.lat], reach));
    if (bounds) map.bringIntoView(bounds, room(), 13);
  });

  // Where the site is for, and the refused place with it (MAP-24).
  $effect(() => {
    if (!refused) return;
    const { lat, lon } = refused;
    map?.bringIntoView(union([allCountries(), [lon, lat, lon, lat]]), room());
  });
</script>

<div
  class="map"
  class:crowded={isCrowded}
  style:--below={`${String(below)}px`}
  role="region"
  aria-label={t.map}
  data-lit={oneOf(shapes ?? NOTHING, plan.chosen).features.length}
  bind:this={container}
></div>
{#if map && !(plan.page === 'why' && story.isOn)}
  <div class="zoom" style:--below={`${String(below)}px`}>
    <button aria-label={t.zoomIn} onclick={() => map?.zoom(1)}>+</button>
    <button aria-label={t.zoomOut} onclick={() => map?.zoom(-1)}>−</button>
  </div>
{/if}
{#if simulation?.isRunning && !story.isOn}<MessageLog {simulation} {theme} />{/if}
<p class="said" role="status">{said}</p>
<!-- One under the other, not over each other. -->
<div class="top" class:crowded={isCrowded}>
  {#if cannot}<p class="note" role="status">{t.noMap}</p>
  {:else if !hasBackground}<p class="note" role="status">{t.mapFailed}</p>{/if}
  {#if plan.isPicking}
    <div class="bar" role="status">
      <span>
        {plan.place
          ? texts.place.moving
          : plan.task === 'companion'
            ? texts.companion.picking
            : texts.find.picking}
      </span>
      <button
        class="small"
        onclick={() => {
          plan.isPicking = false;
        }}
      >
        {plan.place ? texts.find.done : texts.find.cancel}
      </button>
    </div>
  {/if}
</div>

<style>
  .map {
    position: absolute;
    inset: 0;
    background: var(--space);
  }
  /* The middle of the target is the place. */
  .map :global(.target) {
    width: 34px;
    height: 34px;
    border: 3px solid var(--accent);
    border-radius: 50%;
    background: radial-gradient(
      var(--accent) 5px,
      color-mix(in srgb, var(--paper) 70%, transparent) 6px
    );
    box-shadow: 0 0 0 2px var(--paper);
  }
  /* What moves on the air: a packet, a flood's ring, a repeater lighting up (MAP-54, MAP-92,
     MAP-93). Only the inner element is animated: the outer is placed by MapLibre's transform. */
  .map :global(.packet > span) {
    display: block;
    width: 12px;
    height: 12px;
    border: 2px solid var(--paper);
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .map :global(.packet.waiting > span) {
    animation: waiting 1.2s ease-in-out infinite;
  }
  .map :global(.ring > span),
  .map :global(.blink > span) {
    display: block;
    border-radius: 50%;
    pointer-events: none;
    animation: spread ease-out forwards;
  }
  .map :global(.ring > span) {
    width: 160px;
    height: 160px;
    border: 3px solid var(--accent);
  }
  .map :global(.blink > span) {
    width: 36px;
    height: 36px;
    background: var(--accent);
  }
  /* What the companion of the story says, over it (UI-90). */
  .map :global(.bubble > span) {
    display: block;
    max-width: 220px;
    padding: 9px 13px;
    border-radius: 16px 16px 16px 4px;
    color: var(--on-accent);
    background: var(--fill);
    box-shadow: 0 4px 16px rgb(0 0 0 / 25%);
    font:
      500 0.875rem/1.35 'IBM Plex Sans',
      sans-serif;
    transform-origin: 20% 100%;
    animation: say 0.45s 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  @keyframes say {
    from {
      opacity: 0;
      transform: scale(0.5);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .map :global(.bubble > span) {
      animation: none;
    }
  }
  @keyframes waiting {
    50% {
      transform: scale(1.35);
    }
  }
  @keyframes spread {
    from {
      opacity: 0.8;
      transform: scale(0.1);
    }
    to {
      opacity: 0;
      transform: scale(1);
    }
  }
  /* The credit stays in sight (MAP-06). */
  .map :global(.maplibregl-ctrl-bottom-right) {
    bottom: var(--below);
  }
  .crowded :global(.maplibregl-compact-show .maplibregl-ctrl-attrib-inner) {
    display: none;
  }
  /* In the site's colours and letters, light or dark, not MapLibre's white box (MAP-06, UI-14). */
  .map :global(.maplibregl-ctrl.maplibregl-ctrl-attrib) {
    color: var(--muted);
    background: color-mix(in srgb, var(--paper) 78%, transparent);
    backdrop-filter: blur(12px);
    box-shadow: 0 1px 4px rgb(0 0 0 / 14%);
    font:
      0.72rem/20px 'IBM Plex Sans',
      sans-serif;
  }
  .map :global(.maplibregl-ctrl-attrib a) {
    color: inherit;
  }
  .map :global(.maplibregl-ctrl-attrib-button),
  .map :global(.maplibregl-compact-show .maplibregl-ctrl-attrib-button) {
    background-color: transparent;
  }
  /* Its icon is drawn black. */
  :global([data-theme='dark']) .map :global(.maplibregl-ctrl-attrib-button) {
    filter: invert(1);
  }
  /* With the sheet. */
  @media (prefers-reduced-motion: no-preference) {
    .map :global(.maplibregl-ctrl-bottom-right),
    .zoom {
      transition: bottom 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
  }
  .top {
    position: absolute;
    top: 12px;
    right: 12px;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
    pointer-events: none;
    transition: opacity 0.2s;
  }
  /* A raised sheet, or a dialog, leaves no room for them; they are read out still, and seen again after. */
  .top.crowded,
  :global(body:has(dialog[open])) .top {
    opacity: 0;
  }
  .top.crowded > * {
    pointer-events: none;
  }
  .bar,
  .note {
    max-width: min(420px, calc(100vw - 24px));
    margin: 0;
    pointer-events: auto;
    padding: 10px 14px;
    border-radius: 12px;
    color: var(--ink);
    background: var(--paper);
    border: 1px solid var(--line);
  }
  .zoom {
    position: absolute;
    right: 12px;
    bottom: calc(var(--below) + 40px);
    display: grid;
    gap: 6px;
  }
  /* Fingers zoom. */
  @media (max-width: 720px) and (pointer: coarse) {
    .zoom {
      display: none;
    }
  }
  .zoom button {
    width: 44px;
    min-height: 44px;
    padding: 0;
    color: var(--ink);
    background: var(--paper);
  }
  .bar {
    display: flex;
    gap: 12px;
    align-items: center;
  }
</style>
