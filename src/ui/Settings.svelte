<script lang="ts">
  import { plan, texts } from '../app/plan.svelte';
  import Choice from './Choice.svelte';
  import { sayValue } from './setting-text';
  import {
    isPassword,
    isValid,
    HOPS,
    UNSCOPED_HOPS,
    type Changed,
    type ResolvedSettings,
  } from '../domain/settings';

  type Name = keyof Changed & keyof ResolvedSettings;
  type Value = string | number | null;

  interface Props {
    /** Only these, for a row of the review (UI-77); all, with the guest password, when absent. */
    only?: Name[] | undefined;
    /** Told of each change; a value is then kept even where it is the recommended one (MESH-92). */
    onset?: (name: Name) => void;
  }
  const { only, onset }: Props = $props();

  const t = texts.settings;

  /** What is offered (chapter 04); a range where it is low, high and step. */
  const ROWS: { name: Name; offered?: Value[]; range?: [number, number, number] }[] = [
    { name: 'codingRate', offered: [5, 6, 7, 8] },
    { name: 'agcResetInterval', offered: [null, 4, 8, 60, 500] },
    { name: 'femRxGain', offered: [null, 'on', 'off'] },
    { name: 'rxGain', offered: [null, 'on', 'off'] },
    { name: 'pathHashMode', offered: [0, 1, 2] },
    { name: 'loopDetect', offered: ['minimal', 'moderate', 'strict'] },
    { name: 'multiAcks', offered: [0, 1] },
    { name: 'defaultRegion' },
    { name: 'unscoped', offered: ['limit', 'pass', 'drop'] },
    { name: 'unscopedHops', offered: UNSCOPED_HOPS },
    { name: 'dutyCycle', range: [1, 20, 1] },
    { name: 'advertInterval', offered: [0, 60, 90, 120, 180, 240] },
    { name: 'floodAdvertHours', offered: ['key', 0, 12, 24, 48, 72, 96, 168] },
    { name: 'floodMax', offered: HOPS },
    { name: 'floodMaxAdvert', offered: [0, ...HOPS] },
    { name: 'powerSaving', offered: ['on', 'off'] },
  ];

  /** As many choices as fit in a row (UI-51). */
  const FEW = 4;

  const country = $derived(plan.location?.country.file);
  const levels = $derived(
    (country?.levels ?? []).filter((level) => level.default).map(({ id }) => id),
  );

  const offeredFor = (name: Name, offered: Value[] = []): Value[] => {
    const list = name === 'defaultRegion' ? ['none', 'country', ...levels] : offered;
    const now = valueOf(name);
    // One in use that is not offered is shown and kept.
    return list.includes(now) ? list : [...list, now];
  };

  function valueOf(name: Name): Value {
    const value = plan.settings?.[name].value;
    if (Array.isArray(value)) return 'key';
    return value as Value;
  }

  function recommendedOf(name: Name): Value {
    const given = country?.settings[name]?.value;
    const value = given ?? plan.site.defaults.settings[name];
    return Array.isArray(value) ? 'key' : (value as Value);
  }

  const say = (name: Name, value: Value): string => sayValue(name, value, country?.levels ?? []);

  function set(name: Name, value: Value): void {
    if (value !== 'key' && !isValid(name, value)) return;
    const keeps = onset !== undefined || value !== recommendedOf(name);
    plan.changed = { ...without(name), ...(keeps && { [name]: value }) };
    onset?.(name);
  }

  const shown = $derived(only ? ROWS.filter(({ name }) => only.includes(name)) : ROWS);

  function without(name: Name): Changed {
    const entries = Object.entries(plan.changed).filter(([key]) => key !== name);
    return Object.fromEntries(entries);
  }

  function sourceOf(name: Name): string {
    if (!country) return '';
    const setting = country.settings[name];
    return setting ? t.fromCountry(country.names.en, setting.source) : '';
  }

  const dutyWarning = $derived.by(() => {
    const radio = country?.radio;
    const most = radio?.maxDutyCycle;
    const duty = plan.settings?.dutyCycle.value ?? 0;
    const [low, high] = radio?.band ?? [];
    return low !== undefined &&
      high !== undefined &&
      most !== null &&
      most !== undefined &&
      duty > most
      ? t.dutyWarning(most, low, high)
      : null;
  });
</script>

{#each shown as { name, offered, range } (name)}
  <div class="row">
    <label for={`set-${name}`}>{t.names[name]}</label>
    {#if range}
      <span>
        <input
          id={`set-${name}`}
          type="range"
          min={range[0]}
          max={Math.max(range[1], Number(valueOf(name)))}
          step={range[2]}
          value={valueOf(name)}
          oninput={({ currentTarget }) => {
            set(name, Number(currentTarget.value));
          }}
        />
        <output>
          {valueOf(name)}{name === 'dutyCycle' ? ' %' : ''}{valueOf(name) === recommendedOf(name)
            ? ' ★'
            : ''}
        </output>
      </span>
    {:else if offeredFor(name, offered).length <= FEW}
      <Choice
        label={t.names[name] ?? name}
        value={valueOf(name)}
        options={offeredFor(name, offered).map((value) => ({
          value,
          label: say(name, value),
          star: value === recommendedOf(name),
        }))}
        onchoose={(value: Value) => {
          set(name, value);
        }}
      />
    {:else}
      <select
        id={`set-${name}`}
        value={JSON.stringify(valueOf(name))}
        onchange={({ currentTarget }) => {
          set(name, JSON.parse(currentTarget.value) as Value);
        }}
      >
        {#each offeredFor(name, offered) as value (JSON.stringify(value))}
          <option value={JSON.stringify(value)}>
            {say(name, value)}{value === recommendedOf(name) ? ` ★ ${t.recommended}` : ''}
          </option>
        {/each}
      </select>
    {/if}
    {#if sourceOf(name)}<small class="muted">{sourceOf(name)}</small>{/if}
    {#if name === 'unscopedHops'}
      <small>
        <a
          href="?p=why"
          onclick={(event) => {
            event.preventDefault();
            plan.openPage('why');
          }}
        >
          {texts.frame.why}
        </a>
      </small>
    {/if}
    {#if name === 'dutyCycle' && dutyWarning}<p class="warn" role="status">{dutyWarning}</p>{/if}
    {#if name === 'unscoped' && valueOf(name) === 'drop'}
      <p class="warn" role="status">{t.dropWarning}</p>
    {/if}
    {#if name === 'advertInterval' && valueOf(name) === 0}<small>{t.advertOff}</small>{/if}
  </div>
{/each}
{#if !only}<div class="row">
    <label for="set-guest">{t.names.guestPassword}</label>
    <input
      id="set-guest"
      type="text"
      autocomplete="off"
      value={plan.settings?.guestPassword.value ?? ''}
      aria-invalid={plan.changed.guestPassword !== undefined &&
        plan.changed.guestPassword !== null &&
        !isPassword(plan.changed.guestPassword)}
      oninput={({ currentTarget }) => {
        const { value } = currentTarget;
        plan.changed = { ...without('guestPassword'), guestPassword: value === '' ? null : value };
      }}
    />
    {#if sourceOf('guestPassword')}<small class="muted">{sourceOf('guestPassword')}</small>{/if}
  </div>{/if}

<style>
  .row {
    display: grid;
    gap: 4px;
    margin-bottom: 14px;
  }
  span {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  input[type='range'] {
    flex: 1;
    min-height: 40px;
    accent-color: var(--accent);
  }
  p {
    margin: 0;
  }
</style>
