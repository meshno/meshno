<div align="center">

<img src="public/favicon.svg" width="88" alt="">

# MeshNO

**Set up MeshCore radios for the place they stand in.**

[**meshno.github.io**](https://meshno.github.io)

[![Checks](https://github.com/meshno/meshno/actions/workflows/publish.yml/badge.svg?branch=main&event=push)](https://github.com/meshno/meshno/actions/workflows/publish.yml)
[![MeshCore 1.18.0](https://img.shields.io/badge/MeshCore-1.18.0-0a6c62)](https://github.com/meshcore-dev/MeshCore)
[![Licence: AGPL 3.0 only](https://img.shields.io/badge/licence-AGPL--3.0--only-0a6c62)](LICENSE)
[![Pull requests welcome](https://img.shields.io/badge/pull_requests-welcome-0a6c62)](CONTRIBUTING.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme-dark.webp">
  <img src=".github/readme-light.webp" alt="The regions of a repeater in Bergen, listed beside a map of the city">
</picture>

<sub>Map © OpenStreetMap contributors, ESA WorldCover (CC BY 4.0), Mapterhorn</sub>

</div>

[MeshCore](https://github.com/meshcore-dev/MeshCore) is a mesh of small LoRa radios. MeshNO gives each one the
name, regions and settings that its country's community has agreed on. It runs in the browser alone, with no server
behind it.

- **New repeater**: put it on the map, and send its name, regions and settings over USB.
- **Existing repeater**: read, tune and update it over the mesh, through your companion.
- **Companion**: the channels for where you are, as codes to scan.
- **Why regions**: a simulated mesh that shows what they do.
- **Countries**: what Norway, Sweden, Denmark and Finland have chosen, on the map and side by side.

**Something wrong, or your country missing?** [CONTRIBUTING.md](CONTRIBUTING.md) says how to help. A new country is
data, and no change to the code.

## Run it

`npm ci`, then `npm run dev`. The checks, all of them: `npx playwright install chromium` once, then
`npm run check`.

On the dev server, `?simulate` gives a simulated companion and repeater (admin password `password`,
guest `guest`) in place of a radio. It runs at the pace of the air and loses 10 % of the packets in
each direction; `?simulate=0` loses none, `?simulate=30` loses 30 %. `?lab` adds LabLand, an invented
island in the North Sea with the bench's radio (`countries/xl.json`).

`spec/` says what the site does and why, each requirement with its evidence. Code and tests name the
requirements they meet (`MAP-30`, `UI-23`).

## Rules

1. **A framework plus country files.** No country, language, level name or channel is in code.
2. **Simple.** Short, plain code, one job per module. Nothing bigger than what it protects.
3. **Nothing assumed.** A fact has a source, or it is an open question. A claim about the firmware is
   checked in its source.
4. **The map is central**, and explains what is happening.
5. **A wrong, lost or exposed repeater is the worst outcome.** When in doubt, refuse and say why.
   Nothing is dropped silently, nothing half read.
6. Frequency, bandwidth, spreading factor and duty cycle have no default: every country gives them.
7. Region names keep their spelling on air.

## Code

- Svelte, TypeScript, Vite, MapLibre. Strict types, no `any`. What is in `src/domain/` is pure: no page,
  network, clock or storage in it.
- The platform before a library, and no layer or option until a second use needs it. Dead code is
  deleted. A comment says why.
- What comes from a radio, link, file, storage or network is checked where it enters.
- Tests come with the code, one browser test for each flow, and a fixed bug gets a test that failed
  before. They need no radio or network.
- Every text is in `src/text/`, so that it can be translated. English is the only language so far.

### Budgets

Compressed: first paint 50 kB of script, map 460 kB, a country's regions 250 kB, the whole site 10 MB.

## Countries

Every region, level and its name, channel, radio, setting, example and community link comes from
`countries/`. Chapter 03 says how a file is made, `countries/country.schema.json` what it may hold, and
`countries/editor.html` edits one. A new country is its file, its entry in `index.json`, its data folder and
`npx vitest run -u` for the recorded names: no code changes. [CONTRIBUTING.md](CONTRIBUTING.md) has the steps.

The data is made by `tools/data/` from the sources that each file lists with their licences. They, and
not the licence of the code, hold for it; files made from OpenStreetMap are under the ODbL 1.0.

Denmark's regions are held to those of [meshguide.dk](https://github.com/twinoak/meshguide.dk). To make
the record they are tested against again (`tools/meshguide.ts`), its source goes in
`.reference/meshguide/`:

```sh
mkdir -p .reference/meshguide && curl -fsSL https://github.com/twinoak/meshguide.dk/archive/9a5d7f5fd210d863067f87581e75eaf562327d71.tar.gz | tar xz --strip-components=1 -C .reference/meshguide
```

## Radios

What talks to radios is written from the firmware's source, `repeater-v1.18.0`, checked against what
1.19.0 changed (`spec/14-firmware.md`), and tested on a simulation of it. To have it at hand, git-ignored:
`git clone -b repeater-v1.18.0 https://github.com/meshcore-dev/MeshCore.git .firmware`

It has also run on a bench of two radios (Heltec V4 and V3) from Chromium: a new repeater set up over
USB, and a running one read, tuned and updated over the mesh by a companion on USB. **Not yet tried on
a radio**: Web Bluetooth, Android, the browser's own port chooser, tuning with real neighbours.

With a repeater and a companion on this machine's USB, `npm run bench -- <script>` runs the site's own
code against them:

| script | does |
|---|---|
| `probe` | tells which port is which |
| `status` | reads both |
| `setup` | puts both on the bench radio |
| `mesh` | logs in over the air and reads (`BENCH_PASSWORD`, else `password`) |
| `console "<command>" …` | talks to the repeater |
| `e2e` | sets the repeater up over USB for a place in LabLand, and reads back over the air what landed |
| `update` | updates it over the air as the page does (`BENCH_RESTART=1` with a restart) |
| `browser [new\|existing]` | clicks through the page itself in Chromium |

A guard keeps both on 869.475 MHz at 1 dBm, clear of the mesh's 869.618, and never turns power saving
on. Ports are found by asking; `BENCH_REPEATER` and `BENCH_COMPANION` name them instead.
`tools/bench/flash.sh` erases a board and flashes MeshCore with the bench radio as its defaults
(PlatformIO).

## Privacy

The site sends passwords nowhere and puts none in an address. One is kept in the browser only if the
user ticks it. The place is in the address after `#`, which reaches no server. The map's host sees the
visitor's address and the area viewed, and the page says so.

## Publishing

GitHub does it (`.github/workflows/publish.yml`), after every check has passed. What is merged to `main` goes to the
preview, https://meshno.github.io/v3/. `Run workflow` on [Publish](https://github.com/meshno/meshno/actions/workflows/publish.yml)
puts it live.

For the maintainer: `git config core.hooksPath .githooks` switches on
the push hook, which holds commits to the project's identity and to a private list of terms; it is off
in a fresh clone.

## Licence

The code is under the [GNU AGPL, version 3 only](LICENSE).
