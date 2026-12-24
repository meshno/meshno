<script lang="ts" generics="T extends string | number | boolean | null">
  interface Props {
    label: string;
    value: T;
    options: { value: T; label: string; star?: boolean }[];
    onchoose: (value: T) => void;
  }
  const { label, value, options, onchoose }: Props = $props();
  const group = $props.id();
</script>

<div class="choice" role="radiogroup" aria-label={label}>
  {#each options as option (option.value)}
    <label>
      <input
        type="radio"
        name={group}
        checked={option.value === value}
        onchange={() => {
          onchoose(option.value);
        }}
      />
      <span>{option.label}{option.star ? ' ★' : ''}</span>
    </label>
  {/each}
</div>

<style>
  .choice {
    display: flex;
    flex-wrap: wrap;
    padding: 3px;
    border-radius: 10px;
    background: var(--track);
  }
  label {
    flex: 1 1 0;
    cursor: pointer;
  }
  input {
    position: absolute;
    opacity: 0;
  }
  span {
    display: grid;
    place-items: center;
    min-height: 40px;
    padding: 1px 6px;
    border-radius: 8px;
    color: var(--muted);
    text-align: center;
    font-size: 0.8125rem;
    font-weight: 400;
  }
  input:checked + span {
    color: var(--ink);
    font-weight: 600;
    background: var(--thumb);
    box-shadow:
      0 1px 3px rgb(0 0 0 / 15%),
      inset 0 0 0 1px var(--ring);
  }
  input:focus-visible + span {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
</style>
