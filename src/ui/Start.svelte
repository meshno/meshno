<script lang="ts">
  import { loader, say, texts } from '../app/plan.svelte';
  import Logo from './Logo.svelte';
  const t = texts.start;
</script>

<!-- Made by tools/start-picture.ts. -->
<div class="picture">
  <small>{t.pictureCredit}</small>
  <span class="tile"><Logo /></span>
</div>
<h1 tabindex="-1">Mesh<span>NO</span></h1>
<p class="lead">{t.titleBefore} <span>{say(loader.defaults.area.name)}</span></p>
<p>{t.about(say(loader.defaults.area.levels))}</p>
<p><strong>{t.question}</strong></p>

<style>
  .picture {
    position: relative;
    height: 150px;
    margin: 0 0 38px;
    border-radius: 14px;
    background: url('./start-light.jpg') center / cover;
  }
  :global([data-theme='dark']) .picture {
    background-image: url('./start-dark.jpg');
  }
  .picture small {
    position: absolute;
    right: 8px;
    bottom: 6px;
    padding: 0 4px;
    border-radius: 4px;
    color: var(--muted);
    background: color-mix(in srgb, var(--paper) 70%, transparent);
    font-size: 0.7rem;
  }
  .tile {
    position: absolute;
    left: 14px;
    bottom: -38px;
    display: grid;
    place-items: center;
    width: 72px;
    height: 72px;
    border-radius: 18px;
    background: var(--paper);
    box-shadow: 0 4px 14px rgb(21 33 27 / 16%);
  }
  :global([data-theme='dark']) .tile {
    box-shadow: 0 4px 14px rgb(0 0 0 / 40%);
  }
  .tile :global(svg) {
    width: 46px;
    height: 46px;
  }
  h1 {
    font-size: 2.875rem;
    letter-spacing: -0.02em;
    line-height: 1;
    margin: 14px 0 8px;
  }
  h1 span {
    color: var(--accent);
  }
  .lead {
    color: var(--ink);
    font-size: 19px;
    font-weight: 500;
    line-height: 1.3;
  }
  .lead span {
    color: var(--accent);
    font-weight: 600;
  }
  p:not(.lead) {
    font-size: 0.9375rem;
    line-height: 1.55;
  }
  @media (max-width: 720px) {
    .picture {
      height: 104px;
      margin-bottom: 32px;
    }
    .tile {
      bottom: -32px;
      left: 14px;
      width: 60px;
      height: 60px;
      border-radius: 15px;
    }
    h1 {
      font-size: 38px;
      margin-top: 12px;
    }
    .lead {
      font-size: 17px;
    }
    p:not(.lead) {
      font-size: 14.5px;
    }
  }
  strong {
    color: var(--muted);
    font-size: 0.8125rem;
  }
</style>
