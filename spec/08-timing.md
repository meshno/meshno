# 08 Timing and tuning

The three delays of a repeater, and finding them from the neighbours it hears. Tuning is part of
an update over the mesh (chapter 07) and of nothing else.

Evidence as in chapters 04 and 07.

## What the delays do

For the texts and for whoever builds this. A = the airtime of the packet, with its coding rate.

| delay | what it does | evidence |
|---|---|---|
| `txdelay` | before passing on a flood, a random wait of 0 to 5 A × `txdelay` | F `repeater:547-550` |
| `direct.txdelay` | the same before passing on a direct message | F `repeater:551-554` |
| `rxdelay` | a flood heard weakly waits (`rxdelay`^(0.85 − score) − 1) A before it is looked at, at most 32 s, and not at all under 50 ms; so a copy over a better link comes first | F `repeater:542-545`, `src/Dispatcher.cpp:11,240-253` |

- A repeater passes a flood on once, whatever the delays. They decide when, and so which copy
  spreads first, not how often.
- Too short a `txdelay` makes neighbours collide. Too long costs only time. So nothing
  suggested is below the first row of the table.

## The table

| ID | requirement | evidence |
|---|---|---|
| TIME-01 | The delays for a number of neighbours are those of the last row of the `timing` setting whose first number is not above it. | O |
| TIME-02 | Beyond the schema: the first row starts at 0. Each later row starts higher, and none of its three delays is lower than in the row before. Each is within SET-15. The build refuses another table. | O that the build refuses |
| TIME-03 | A repeater nothing is known about gets the first row. Nothing suggested is below it, whatever is counted. | O |
| TIME-04 | `txdelay` and `direct.txdelay` from the table are written with one decimal, `rxdelay` without decimals when whole. | O |

With the default table: 0 to 3 neighbours give 1.2, 0.6, 3; 4 give 1.3, 0.7, 3; 8 give 1.7, 0.8,
4; 11 give 2.0, 0.9, 7; 12 and more give 2.0, 0.9, 8.

## A new repeater

| ID | requirement | evidence |
|---|---|---|
| TIME-05 | Over USB the first row is sent. There is nothing to choose, and the block says that it is the start and that timing is tuned once the repeater stands where it will stay. | O |
| TIME-06 | The end of a USB run says the same (USB-44), without a button. | O |

## In the review

| ID | requirement | evidence |
|---|---|---|
| TIME-10 | The timing row is always among the changes, as nothing tells whether a repeater was tuned, and its neighbours change. It is counted as a change only if it is one. | O |
| TIME-11 | Its choice is automatic, at first, or by hand. | O |
| TIME-12 | Automatic: the row says that the delays are found from its neighbours. It has no lines until they are. | O |
| TIME-13 | By hand: the three values, valid as SET-15, a decimal comma taken as a point. All three are sent. Below the first row's `txdelay` or `direct.txdelay` it is warned that neighbours collide more often. | O |
| TIME-14 | The delays the repeater has are read when the user asks (MESH-62). Neither choice needs them. | O |
| TIME-15 | Tuning puts nothing on the air until the user sends with the row ticked and automatic. The button says that it tunes and sends. | O |

## Whether to ask its neighbours first

A repeater learns of a neighbour from an advert heard without hops, or from an answer to
`discover.neighbors`. Its table is empty after a restart (F `repeater:655-658,842,886-888`).

| ID | requirement | evidence |
|---|---|---|
| TIME-20 | Up for less than 24 hours, or not known: always asked, without a tick, and the row says why: `It has been up under 24 hours … so it asks its neighbours first (about a minute)`. | O |
| TIME-21 | Up for 24 hours or more: a tick, on if it has been up no longer than the highest `floodAdvertHours`, else off. With the default, 85 hours. | O; by then every neighbour that adverts has been heard |

## Tuning

| ID | requirement | evidence |
|---|---|---|
| TIME-30 | Tuning is the first part of a run. What it finds goes straight into the send run, with no pause to confirm. | O |
| TIME-31 | Without asking: the table is read once (TIME-50). | O |
| TIME-32 | With asking: rounds. Each is `discover.neighbors`, its `OK`, the silence (TIME-34), and one reading of the table. The table is not read before the first round. | O |
| TIME-33 | `discover.neighbors` is sent at most twice for a round. | F `repeater:868`: each uses one of a neighbour's four answers in 120 s |
| TIME-34 | In the silence nothing is sent to the repeater: no command, reading, console line or advert. | F a repeater that sends hears nothing meanwhile |
| TIME-35 | The silence starts with the `OK` and lasts 41 times the airtime of 40 bytes at coding rate 4/8 on the repeater's radio settings, in whole seconds, rounded up, and at most 60 s. | F `repeater:815`: an answer of 40 bytes waits up to 4 × 5 A × `txdelay`, at most 2.0, which is 40 A, and takes A itself; `repeater:852`: answers after 60 s are dropped. O |
| TIME-36 | The airtime is as RadioLib gives it, with explicit header and checksum, and a preamble of 32 symbols at spreading factor 8 or less, else 16. | F `radiolib/RadioLibWrappers.cpp:162-164`, `radiolib/RadioLibWrappers.h:56`, from 1.16.0; 16 at 1.15.0 |
| TIME-37 | There are at least two rounds and at most four. A third or fourth follows only if the last one found a repeater, by its key, that the table did not hold before. The first reading is not "found". | O |
| TIME-38 | The user can stop asking at any time. The round is given up, the table is read once, and what is there is counted. | O |
| TIME-39 | Stop ends the whole run at once, reads nothing more, and goes back to the review as it was. | O |
| TIME-40 | Progress shows the round, the seconds of silence left and how many are found. The bar covers the whole of tuning and never goes back: the first two rounds fill most of it, as most runs have two, and a third and fourth the rest. | O |
| TIME-41 | If `discover.neighbors` is refused or not answered, the rounds end. If no table has been read, it is read once, and tuning has failed (TIME-63). | O |
| TIME-42 | The companion's clock is set and `clock sync` sent to the repeater after tuning, as the first lines that are sent. A clock that is ahead is not an error. Another error, or no answer, is shown and the run goes on. Tuning again does not repeat it. | F `repeater:85,355`: how long ago is counted by the repeater's own clock, so a clock set before would make every entry old; H: one 240 days behind showed a neighbour heard seconds before as 240 days old. O |

Silence at some settings:

| radio | airtime of 40 bytes | silence |
|---|---|---|
| SF 8, 62.5 kHz | 542 ms | 23 s |
| SF 7, 62.5 kHz | 287 ms | 12 s |
| SF 10, 250 kHz | 411 ms | 17 s |
| SF 11, 250 kHz | 756 ms | 31 s |

## Reading the table

| ID | requirement | evidence |
|---|---|---|
| TIME-50 | The neighbours are read by the binary request, version 0, ten at a time, newest first, with eight bytes of each key, until as many have come as the first page says there are. | F `repeater:276-362`, the same at 1.15.0; ten fit in a reply. The `neighbors` command stops at 134 characters, `repeater:1112` |
| TIME-51 | A page is waited for one and a half times as long as MESH-50 says, and asked for as MESH-51 says, each asking logged. | O; a page is several times as long as a command |
| TIME-52 | No page answered: MESH-54 and MESH-55, then tuning has failed. | O |
| TIME-53 | A page lost after another came: the reading goes on from that page, up to four times in all, 0.5, 1 and 2 s apart. The path is not forgotten. | O; the repeater answers, so the path works |
| TIME-54 | In a later round, a first page whose total is what is held means that nobody new was heard. No more is read, and what is held stands. A smaller total, fewer entries than the total, or a neighbour read twice, as the table moved between pages, is a failed reading and done again as TIME-53. | F `repeater:1136-1145,886-888`: entries go only by command or restart |
| TIME-55 | An empty first reading is believed after four. | O |
| TIME-56 | One line in the history stands for a reading: the page asked for, how often, and at the end how many it holds or why it failed. | O |

## Counting

| ID | requirement | evidence |
|---|---|---|
| TIME-57 | A neighbour counts if it was heard no more than 4 days ago with a signal above 0 dB. | O |
| TIME-58 | The build refuses a `floodAdvertHours` above 96. | O: a neighbour could otherwise be too old between two adverts |
| TIME-59 | Dropped with the confirm screen (2026-12-22): the neighbours are not shown, so not named. | O |

## What it found

| ID | requirement | evidence |
|---|---|---|
| TIME-60 | When tuning has found its table, the run goes on by itself: the delays for the neighbours that count (TIME-57) are sent in their place (TIME-66). With none that count, they are the table's first row (TIME-03). | O (2026-12-22) |
| TIME-61 | Dropped (2026-12-22): the neighbours and why one does not count are not listed. | O |
| TIME-62 | Dropped (2026-12-22): there is no pause, countdown or choice to tune again. | O |
| TIME-63 | If tuning fails (TIME-41, TIME-52), it is skipped: no timing line is sent, the other rows go, and the review after says in one line that timing was not tuned, why, and that it can be tuned later. The timing row stays ticked, marked failed. | O (2026-12-22) |
| TIME-64 | If all three delays were read and are those found, none is sent, and the review after says so. | O |
| TIME-65 | If nothing is left to send, the run ends at once, saying so (TIME-64). | O |
| TIME-66 | Continuing sends the three delays found, in their place among the lines (MESH-110). Their `OK` is enough, and they are not read back. | O |
| TIME-67 | Dropped (2026-12-22): there is no skipping, but a failure (TIME-63). | O |

Builds hold at most 50 neighbours, a few 8 or none (`MAX_NEIGHBOURS` in `variants` at
`repeater-v1.18.0`). Those can only give too low a number, which TIME-03 makes harmless.

## Not proven on hardware

TIME-35 and TIME-42 as they are here. More than two rounds, and more than three neighbours.
Two rounds with a silence of 20 s were run on a Heltec V4 at 1.18.0, in direct range.
