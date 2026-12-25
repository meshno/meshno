# 14 Firmware facts

What the site knows about boards and firmware, used by chapters 04, 06 and 07.

Evidence: **F** firmware, as `file:line` at tag `repeater-v1.18.0` (`variants/` is left out).
**E** EasySkyMesh, as below. **O** a decision of the project.

## Amplified boards

| ID | requirement | evidence |
|---|---|---|
| FW-01 | A board is the one whose name below is the whole answer to `board`. Nothing looser counts. | F `src/helpers/CommonCLI.cpp:286`; the Ikoka builds differ only there |
| FW-02 | Where two sources differ, the lower power counts. | O, README, "Rules", 5 |
| FW-03 | The damage limit is the power a source says not to pass to avoid damage, or a chip's input limit. A dash: none is given, which does not mean that there is none. | F |
| FW-04 | The highest is the damage limit. Without one it is the highest power the source gives the output for, or the suggested one if it gives none. A higher power cannot be chosen; if the repeater has one, the choice starts at the highest. | O, README, "Rules", 5; the firmware's `MAX_LORA_TX_POWER` alone is often just the chip's own highest |
| FW-05 | The output is the table's. Between two values it is the lower one plus 1 dB for each dB, but not above the higher one. Below the lowest it is rough: the power plus the lowest's gain, and the page says so. It says the output is within the country's limit only where the lowest is; otherwise it warns that it may be above. Without any, it says that the output is not known. | O; an estimate, on the high side: an amplifier near its highest falls by less than 1 dB for each dB |

All numbers are dBm, and power is at the chip (SET-12).

| `board` | suggested | highest | damage limit | output, power → antenna | evidence |
|---|---|---|---|---|---|
| `Heltec V4 OLED`, `Heltec V4 TFT`, `Heltec V4.3 OLED`, `Heltec V4.3 TFT` | 10 | 22 | – | 10 → 22, 17 → 28, 22 → 28 | E as below; F `heltec_v4/platformio.ini:29-30`, `heltec_v4/HeltecV4Board.cpp:58-62`, `docs/faq.md:827-828` |
| `Heltec V4 R8 OLED`, `Heltec V4 R8 TFT` | 10 | 17 | – | 10 → 22, 17 → 28 | E as below, `heltec_v4_r8/platformio.ini:29@PowerSaving-v18`; F `heltec_v4_r8/platformio.ini:29`, `heltec_v4_r8/HeltecV4R8Board.cpp:80-84` |
| `Heltec T096` | 9 | 22 | – | 9 → 22, 17 → 28, 22 → 28 | E as below; F `heltec_t096/platformio.ini:23-24` |
| `Heltec Tracker V2` | 9 | 22 | – | 9 → 22, 17 → 28, 22 → 28 | E as below; F `heltec_tracker_v2/platformio.ini:24-25` |
| `Heltec Tower V2` | 12 | 22 | – | 22 → 29 | F `heltec_tower_v2/platformio.ini:14-15` |
| `Ikoka Stick-E22-30dBm (Xiao_nrf52)`, `Ikoka Nano-E22-30dBm (Xiao_nrf52)`, `Ikoka Handheld E22 30dBm (Xiao_nrf52)` | 19 | 19 | 19 | 19 → 30 | F `docs/faq.md:825`: "do not exceed (risk of burn out)", though built for 20, `ikoka_stick_nrf/platformio.ini:51-56`, `ikoka_nano_nrf/platformio.ini:51-56`, `ikoka_handheld_nrf/platformio.ini:97`. The handheld's module is taken to be the same |
| `Ikoka Stick-E22-33dBm (Xiao_nrf52)`, `Ikoka Nano-E22-33dBm (Xiao_nrf52)` | 9 | 9 | 9 | 9 → 33 | F `ikoka_stick_nrf/platformio.ini:66-71`, `ikoka_nano_nrf/platformio.ini:64-69`, `docs/faq.md:826` |
| `LilyGo T-Beam 1W` | 22 | 22 | – | 22 → 32 | F `lilygo_tbeam_1w/platformio.ini:31-32` |
| `Meshadventurer` | 9 | 19 | 19 | | F built for 22, `meshadventurer/platformio.ini:46`, with the E22-900M30S, `meshadventurer/variant.h:20-22`, whose limit is 19, `docs/faq.md:825`. The module is the user's own, and an E22-900M33S takes 9, `docs/faq.md:826` |
| `Meshnology W12` | 5 | 5 | 5 | 5 → 22 | F `meshnology_w12/platformio.ini:30`, which also allows 13; `:31@repeater-v1.17.1` says that the amplifier's data sheet allows 5 |
| `RAK 3401` | 22 | 22 | – | | F `rak3401/platformio.ini:12`, amplifier `rak3401/variant.h:158` |
| `Station G2` | 7 | 19 | 19 | 7 → 27, 9 → 30, 15 → 34.5, 19 → 36.5 | F `station_g2/platformio.ini:20-21`, `docs/faq.md:820-824` |
| `Station G3 ESP32` | 7 | 7 | – | | F `station_g3_esp32/platformio.ini:24`: depends on jumpers, and on `radio.fem.txgain` |

The names and powers are the same at 1.15.0, 1.16.0, 1.17.0, 1.17.1 and 1.19.0 where the board is there,
but for the W12, built for 4 before 1.18.0. EasySkyMesh builds the V4, V4 R8, T096 and Tracker V2 for 17
since `743bb28f` on `PowerSaving-v18`, which says that 17 gives 28.

### Not in the list

| board | why | evidence |
|---|---|---|
| `Ikoka Stick-E22-22dBm (Xiao_nrf52)`, `Ikoka Nano-E22-22dBm (Xiao_nrf52)` | no amplifier | F `ikoka_stick_nrf/platformio.ini:37-41`, `ikoka_nano_nrf/platformio.ini:39-43` |
| `Seeed Wio Tracker L1` | also the answer of the 1 W one, which has an amplifier that can be switched off; both are built for 22 | F `wio-tracker-l1-1w/WioTrackerL1Board.h:40-42`, `wio-tracker-l1/WioTrackerL1Board.h:33-35` |
| `Generic ESP32` | E22 modules, with or without an amplifier, and several boards without one; all are built for 22 | F `generic-e22/target.cpp:4`, `generic-e22/variant.h:20-22`, `src/helpers/ESP32Board.h:153` |
| `Heltec RC52` | MeshCore from 1.19.0, EasySkyMesh from 18. It has a front end, but the source does not say what it adds; built for 22 | E `heltec_rc52/variant.h:81`, `heltec_rc52/platformio.ini:24`; F `variants/heltec_rc52/HeltecRC52Board.cpp@repeater-v1.19.0` |
| `LilyGO T-ETH Elite` | built for 8, and the source does not say why | F `lilygo_teth_elite/platformio.ini:27` |
| `GAT562 30S Mesh Kit` | the name suggests an amplifier, the source shows none; built for 22 | F `gat562_30s_mesh_kit/platformio.ini:16` |

On these, USB-47 and MESH-104 hold: power above the board's own is never set unasked.

## MeshCore 1.19.0

The rest of `spec/` cites 1.18.0. What 1.19.0 (2026-12-03) changed was read in full where the site
meets it, on 2026-12-25; it was not run on a radio. F, at `repeater-v1.19.0`:

| what changed | what it means here |
|---|---|
| `get advert.loc` and `set advert.loc`, on every board; `gps advert` stays, on boards with GPS (`CommonCLI.cpp:371-404,476-490,706-719`) | SET-58 |
| An admin, guest or read-only password that is the same as another is refused (`CommonCLI.cpp:270-280,491-512`) | SET-55 |
| `ro.password`, a login that can read and not change (`simple_repeater/MyMesh.cpp:115-118`) | it answers as a guest does, not as admin; not offered |
| `gps` commands answer `OK` and `Error, …` (`CommonGpsPrefs.cpp`) | USB-32 takes both |
| Text that is not valid UTF-8 is dropped, by repeater and companion (`simple_repeater/MyMesh.cpp:837`, `BaseChatMesh.cpp:246-248`) | none: what is sent is valid |
| A packet scoped to region 0 counts as without a region, for `region denyf *` and `flood.max.unscoped` (`RegionMap.cpp:191`, `RoutingPolicy.h:20`) | none: the site sends no such packet |
| `RegionMap` commands, timing, preamble and the companion's frames | the same |

## EasySkyMesh

Read at `github.com/IoTThinks/MeshCore`, branches `PowerSaving-v15` (`88c5c6b5`), `-v16` (`c08b3ffe`),
`-v17` (`db783fca`) and `-v18` (`3957b6f4`), and the release notes of `IoTThinks/EasySkyMesh`, on 2026-11-24.

| version | MeshCore | evidence |
|---|---|---|
| 15 | 1.15.0 | E release notes; the branch holds that tag |
| 16, 16.1 | 1.16.0 | E release notes of 16; both are from the branch `-v16`, which holds that tag and no later one |
| 17 | 1.16.0 | E release notes, also from the branch `-v16` |
| 17.1 | 1.17.1 | E release notes; the branch `-v17` holds that tag |
| 18 | 1.18.0 | E release notes; the branch holds that tag |
| 19 | 1.19.0 | E release notes; the branch `-v19` (`69b19027`, read 2026-12-25) holds that tag |

| ID | requirement | evidence |
|---|---|---|
| FW-06 | The first two numbers of the version pick the row, and a missing second number is 0. The third is ignored. | O; E 17.1.3 to 17.1.7 are all 17.1 |
| FW-07 | A version before 15 is refused as too old. One after 19 is taken as USB-18 says. One between that is not in the table is refused, as unknown. | O |

- `board` answers the same names as MeshCore, and the powers are the same, but for the 17 named above.
- `RegionMap.cpp` is the same as in the MeshCore release in every branch, and `RoutingPolicy.h` in `-v17` to `-v19`.
- Power saving is on in a new installation from branch `-v17`. In `-v18` an ESP32 with USB of its own
  sleeps 10 s after power-up, and others after 5 minutes, where MeshCore waits two (`main.cpp:31-37`). It sleeps
  for a second at a time, not 30, and stays awake for 30 s after its user button woke it
  (`main.cpp:231`, `ESP32Board.h:110-128`). Chapter 06 does not rely on the button.
