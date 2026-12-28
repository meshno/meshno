# 04 Settings and commands

Every setting of a repeater, the commands that set it, and the plan for its regions. Both
chapter 06 (USB) and chapter 07 (mesh) send what this chapter makes. Timing is chapter 08.

Evidence: **F** firmware, as `file:line` at tag `repeater-v1.18.0` unless another is given
(files without a folder are in `src/helpers`). **S** the simulated region table described under
*Tested*. **H** seen on a radio. **O** a decision of the project.

## Values

| ID | requirement | evidence |
|---|---|---|
| SET-01 | A setting's value is the user's, else the country's, else the default. A country's value replaces the default whole. | O |
| SET-02 | When the place moves to another country, a value the user has not changed becomes that country's. One the user changed stays. | O |
| SET-03 | Every value is checked against this chapter when it enters, whether typed, or read from a link, storage, a country file or a radio. One that fails is never put in a command. | O |
| SET-08 | A value read from a repeater that is not valid here is shown as it is, and not sent back. The user may choose a valid one instead. | O |
| SET-04 | No value contains a control character (Unicode category Cc). | O; F `examples/simple_repeater/main.cpp:142,149`: one would start another command |
| SET-05 | A number is written in plain decimal, with a point, without an exponent. | F `CommonRadioPrefs.cpp:44-47` |
| SET-06 | Each setting shows the recommended value, and where it comes from if the country gives it. | O |
| SET-07 | Lengths are counted in bytes of UTF-8. | F `CommonCLI.h:29-67` |

## Settings

*Valid* is what SET-03 accepts; *offered* is what the user can choose, where that is less. A
value in use that is valid but not offered is shown and kept.

| ID | setting | command | valid | offered | evidence |
|---|---|---|---|---|---|
| SET-10 | radio | `set radio <MHz>,<kHz>,<sf>,<cr>` | the country's, with coding rate 5 to 8 | coding rate | F `CommonRadioPrefs.cpp:39-57`; O |
| SET-11 | duty cycle, % | `set dutycycle <n>` | 1 to 100, whole | 1 to 20 | F `:88-91`; O |
| SET-12 | transmit power at the chip, dBm | `set tx <n>` | 1 to 22, whole | | F `:141-145` takes any; O |
| SET-13 | gain reset, s | `set agc.reset.interval <n>` | 0 to 1020, a multiple of 4; or not sent | not sent, 4, 8, 60, 500 | F `:167-171`, `CommonCLI.h:122-123`; O |
| SET-14 | front-end receive gain | `set radio.fem.rxgain <v>` | `on`, `off`; or not sent | | F `CommonCLI.cpp:543@repeater-v1.17.0`; the boards' own since 1.18.0 (`variants/heltec_v4/HeltecV4Board.cpp:95-112` and five others): a Heltec V4 with the GC1109 answers `Error: unsupported`, only the V4.3 can switch it, seen on the bench; O |
| SET-28 | boosted receive gain | `set radio.rxgain <v>` | `on`, `off`; or not sent | | F `CommonRadioPrefs.cpp:126-134`, `CommonCLI.cpp:549@repeater-v1.15.0`; O: as meshguide.dk does, in Denmark |
| SET-15 | delays | `set txdelay`, `set direct.txdelay`, `set rxdelay` | 0 to 2, 0 to 2, 0 to 20 | chapter 08 | F `CommonRadioPrefs.cpp:152-228`; the same at 1.16.0 |
| SET-16 | relaying | `set repeat on` | always sent over USB, never over the mesh | | F `CommonCLI.cpp:538-541`: a repeater set up before may have it off, and would relay nothing; O |
| SET-17 | path hash | `set path.hash.mode <n>` | 0, 1, 2 | | F `CommonRadioPrefs.cpp:179-187` |
| SET-18 | loop detection | `set loop.detect <v>` | `minimal`, `moderate`, `strict` | | F `CommonCLI.cpp:587-600` |
| SET-19 | double acknowledgements | `set multi.acks <n>` | 0, 1 | | F `CommonRadioPrefs.cpp:195-198` |
| SET-20 | hop limit, all floods | `set flood.max <n>` | 1 to 64; 64 is no limit | 1, 2, 3, 4, 5, 6, 8, 10, 16, 32, 64 | F `CommonCLI.cpp:568-576`, `RoutingPolicy.h:18`: 0 would relay no flood; O |
| SET-21 | hop limit, adverts | `set flood.max.advert <n>` | 0 to 64; 0 relays no advert, 64 is no limit | 0, 1, 2, 3, 4, 5, 6, 8, 10, 16, 32, 64 | F `CommonCLI.cpp:559-567`, `RoutingPolicy.h:20`; O |
| SET-22 | zero-hop adverts, minutes | `set advert.interval <n>` | 0 (off), or 60 to 240, even | in steps of 10 | F `CommonCLI.cpp:503-512` stores half |
| SET-23 | flood adverts, hours | `set flood.advert.interval <n>` | 0 (off), or 3 to 168; or by key (SET-40) | | F `CommonCLI.cpp:493-502` |
| SET-24 | messages without a region | `region allowf *` or `region denyf *` | limit, pass, drop | | F `CommonCLI.cpp:918-933` |
| SET-25 | their hop limit | `set flood.max.unscoped <n>` | 1 to 64, where 64 is no limit and is sent for pass; not sent for drop | 1, 2, 3, 4, 5, 6, 8, 10, 16, 32 | F `CommonCLI.cpp:550-558`, `RoutingPolicy.h:19`: 0 would relay none; O |
| SET-26 | default region | `region default <name>`; `region default <null>` for none | none, or a level the country allows, where the place has it | | F `CommonCLI.cpp:957-977` |
| SET-27 | power saving | `powersaving <v>` | `on`, `off` | | F `CommonCLI.cpp:439-456` |

| ID | requirement | evidence |
|---|---|---|
| SET-30 | A duty cycle above the country's limit is warned against, naming the limit and the band. | O |
| SET-31 | With zero-hop adverts off, the page says that the repeater sends one when it starts all the same. | F `platformio.ini:32`, `examples/simple_repeater/main.cpp:118-120` |
| SET-32 | Dropping messages without a region is warned against: it cuts off everyone who has not set regions. | O |
| SET-33 | If the chosen default region's level does not exist at the place, the page says so, none is set, and the choice is kept. | O |

## Flood adverts by key

| ID | requirement | evidence |
|---|---|---|
| SET-40 | By key, the hours are `lo + h mod (hi - lo + 1)`, with `lo` and `hi` from the setting. `h` starts at 0; for each of the 64 characters of the public key in upper-case hex, `h` becomes `(31 h + the character's code) mod 2^32`. | O; as meshguide.dk does, so that both give a repeater the same hour |
| SET-41 | Until the key is known: 72, and the block says so. | O |

With 60 and 85: 64 times `0` gives 66; 64 times `F` gives 68; 4 times `0123456789ABCDEF`
gives 84; 64 times `a` (read as `A`) gives 76.

## Name, owner, passwords, position

| ID | requirement | evidence |
|---|---|---|
| SET-50 | The name is the country's template filled in, with spaces at the ends removed and several in a row made one: `set name <name>`. | O |
| SET-51 | The name is at most 23 bytes. The stored name may be longer, but an advert holds 32 bytes: one for its kind, eight for the position, the rest for the name. | F `src/MeshCore.h:12`, `AdvertDataHelpers.cpp:4-26`, `CommonCLI.cpp:170-180` |
| SET-52 | The name has none of `[ ] \ : , ? *`. | F `CommonCLI.cpp:22-28,531-537` |
| SET-53 | If the typed place starts with what the template puts in front, the user is told to leave it out. | O |
| SET-54 | Owner info is at most 119 bytes, and `\|` in it is a line break: `set owner.info <text>`, sent only if filled in. The page says that anyone can read it without logging in. | F `CommonCLI.h:67`, `CommonCLI.cpp:577-587`, `examples/simple_repeater/MyMesh.cpp:586-587`; O |
| SET-55 | A password is at most 15 bytes, with spaces at the ends removed, other white space kept: `set guest.password <p>` and `password <p>`, each sent only if filled in. One of only spaces is refused, and so is the same one for both: from 1.19.0 a repeater refuses it, and before, it lets a guest in as admin. | F `CommonCLI.h:31,39`, `CommonCLI.cpp:267-272,513-516`; `CommonCLI.cpp:270-280,491-502@repeater-v1.19.0` |
| SET-56 | The position is shared from the pin, from the repeater's GPS, or not at all; as the settings recommend. On a running repeater see MESH-87. | O |
| SET-57 | From the pin: `set lat <n>`, `set lon <n>`, with five decimals. Not at all: both 0, as an earlier position would otherwise be sent on; but on 1.19.0 or newer neither, as every board takes `none` there (SET-58). | F `CommonCLI.cpp:170-180,542-549`; O |
| SET-58 | From the pin: also `gps advert prefs`, which shares the stored position. Not at all: `gps advert none`, as `prefs` would share 0, 0. Neither is sent where `gps advert` answered so already, or `Unknown command`, as a board without GPS commands does. An answer that is missing is no reason to leave it out. So it is in the copied block too, and over the mesh when `gps advert` was not read. A repeater read as 1.19.0 or newer gets `set advert.loc prefs` or `none` in its place, which boards without GPS know too, so it is sent after `Unknown command` as well. | F `CommonCLI.cpp:346,390-416,482`, `AdvertDataHelpers.h:29-30`, the same at 1.15.0, 1.16.0 and 1.17.1; O |
| SET-59 | From the GPS: `gps on`, `gps advert share`; on 1.19.0 or newer `gps on`, `set advert.loc share`, which boards built without GPS commands take too. A board with no GPS then sends 0, 0, and not an earlier position. | F `CommonCLI.cpp:347-354,409-412`; `CommonCLI.cpp:476-490@repeater-v1.19.0` |
| SET-60 | Until `gps advert` has been answered as SET-58 sets it, or `set advert.loc` as done, or `Unknown command`, the page does not say that the position is no longer shared, nor that only the pin is. | F `CommonCLI.cpp:390-416`; O |
| SET-61 | `gps advert` is not read again after it is set, over USB or the mesh: the reply of the set is the check. | O |

## The block

| ID | requirement | evidence |
|---|---|---|
| CMD-01 | The block for USB is these lines in this order: SET-10 to SET-14; SET-28; SET-15 to SET-23; `set name`; position; `gps …`; guest password; owner info; admin password; REG-20; SET-25; REG-21 to REG-26; `powersaving`; `reboot`. | O; `powersaving` last but one, see USB-26 |
| CMD-02 | One list of lines is shown and copied. In a run, what is shown is what is sent. | O, USB-22 |
| CMD-03 | Comments in the block start with `#`, explain it, include the country's note on its tree, and are neither sent nor copied. | O |
| CMD-04 | With no repeater read, the block is made for one that has no regions, and whose other settings are not known. It has no `set tx` (CMD-07). | O |
| CMD-05 | A line longer than its transport allows is not made: 158 bytes over USB, and over the mesh as chapter 07 says. | F, USB-08 |
| CMD-06 | With no place, or no place part in the name (CTRY-55), there is no block. | O |
| CMD-07 | `set tx` is in the block only after the board has been read and the power settled (USB-27 to USB-29, USB-47). | F `variants/ikoka_stick_nrf/platformio.ini:66-71` is built for 9 dBm "to avoid hardware damage", `variants/station_g2/platformio.ini:20-21` for 7, with 19 the most "without burning out the PA"; a repeater does not hold `set tx` to that: `CommonRadioPrefs.cpp:141-145`, `radiolib/RadioLibWrappers.cpp:50-55`; O |
| CMD-08 | Where the block has no `set tx`, the page says that the board keeps the power it has. | O |
| CMD-09 | The commands to copy are made for a MeshCore release the user chooses: `1.19 or newer`, chosen from the start, or `1.16 to 1.18`. They differ in SET-58. A later release that needs other commands is one more choice (`COPY_FOR` in `src/domain/firmware.ts`). It has no part in what is sent by USB or over the mesh, which goes by the release read. | O (2026-12-28), after a user with 1.19 on a board without GPS had to send `set advert.loc prefs` by hand; H Heltec V3, 1.19.0 built without GPS support: with `none` set, `gps advert prefs` is `Unknown command` and it stays `none`; `set advert.loc prefs` is `OK`, and kept over a restart |
| CMD-10 | What is copied begins with `powersaving off`, and has it once. The page says to paste the last two lines together. `region save` stays after `region default`, which saves too: it alone says that saving failed. | H Heltec V3, 1.19.0, more than 2 minutes up: `reboot` sent after `powersaving on` was lost, and both in one paste restarted it after 30 s, 3 of 3; with power saving on it stopped answering between 113 and 123 s after its start; F `CommonCLI.cpp:913-917,957-977` |

60.3975, 5.3245 in Bergen, nothing changed by the user, no repeater read:

```
set radio 869.618,62.5,8,8
set dutycycle 10
set agc.reset.interval 4
set radio.fem.rxgain off
set txdelay 1.2
set direct.txdelay 0.6
set rxdelay 3
set repeat on
set path.hash.mode 1
set loop.detect minimal
set multi.acks 0
set flood.max 64
set flood.max.advert 8
set advert.interval 0
set flood.advert.interval 72
set name NO-5003 Bergenhus
set lat 60.39750
set lon 5.32450
gps advert prefs
region allowf *
set flood.max.unscoped 6
region def europe eu|europe no no-vest|no no-46 no-4601|no-46 no-4627|no no-bergen|no bgo
region default no
region save
powersaving on
reboot
```

## Reading a repeater's regions

| ID | requirement | evidence |
|---|---|---|
| REG-01 | `region` gives the tree: `*` first, one space deeper for each level, `F` where floods are allowed, `^` on the home region. Each line ends in a line feed. As a name may end in `^` too, such a region is asked for by `region get` without it. | F `RegionMap.cpp:52-55,288-309` |
| REG-02 | A `region` reply under 159 bytes is whole, but for regions in a ring, which no tree shows. A plan that they stop has saved nothing. | F `RegionMap.cpp:7-19,311-317` |
| REG-03 | One of 159 bytes is cut. Its last line is dropped unless it ends in a line feed. Then `region list allowed` and `region list denied` are read, and `region get <name>` for each name in them that the tree did not show. | F `CommonCLI.cpp:934-945,1005-1023` |
| REG-04 | A `region get` reply counts only if it names exactly the region asked for. Another name, or `Err - unknown region`, means that the repeater does not have it. | F `RegionMap.cpp:219-232`: it also finds a longer name that starts the same |
| REG-05 | A list of 127 bytes or more may leave names out. Then each region not seen that is wanted or added by hand is asked for by name, and the page says that the repeater may have regions it cannot show. | F `RegionMap.cpp:335-343` |
| REG-06 | `region default` gives the default region; `<null>` is none. | F `CommonCLI.cpp:978-980` |
| REG-07 | If one of these is not answered, or with something else than it answers, no region line is sent, and the page says why. Over USB the run stops. | O |
| REG-08 | Region names are compared exactly, without one `#` in front, which the tree and the lists leave out and `region get` and `region default` do not. | F `RegionMap.cpp:208-217,294,338`, `CommonCLI.cpp:939,980` |
| REG-09 | A region name read from a repeater is valid if it is UTF-8, 1 to 30 bytes, of characters the firmware accepts, without control characters, and not with a further `#` in front, which would find another. One that is not is shown as it is and named in no line, and a region it sits under is not offered for removal. | SET-08; F `RegionMap.cpp:52-55`, `RegionMap.h:18` |

## What to do with each

| ID | a region is | if | then |
|---|---|---|---|
| REG-10 | wanted | the place carries it, with this device's limits (chapter 02) | there, with floods allowed, afterwards |
| REG-11 | added by hand | the user added it | there, with floods allowed, afterwards |
| REG-12 | ours, not fitting | any country's zones, country or `always` regions, or the airports, open or retired, give its name, and it is not REG-10, REG-11 or REG-19 | offered for removal, ticked; over the mesh see MESH-72 and MESH-74 |
| REG-19 | ours, within wider limits | ours as in REG-12, not REG-10 or REG-11, and it would be wanted if every limit were 100 km, or its own highest if that is less; never an airport | offered for removal, not ticked |
| REG-13 | another | none of the above | stays, as it is, unless the user removes it by hand |

Evidence for all: O. REG-19 is there because limits belong to one device and
are not stored on the repeater: without it, limits its operator had widened would be undone.

| ID | requirement | evidence |
|---|---|---|
| REG-14 | Those of REG-12 and REG-19 are listed with what each is (name and level), each with its own tick. Unticked, it stays. Those of REG-19 say that wider limits would give them. | O |
| REG-15 | Those staying are listed too. | O |
| REG-16 | Every country's names are loaded to recognise them, and only when the repeater has a region that is not wanted. For REG-19 the areas of every country within 100 km are loaded, and only then. | O |
| REG-17 | A name added by hand is 1 to 30 bytes of letters and digits of any script, `-` and `_`. It is refused if the repeater has it in any mix of upper and lower case, or if it is one of ours; then the user is pointed to the limits. | F `RegionMap.cpp:52-55`, `RegionMap.h:18`; O |
| REG-18 | If more than 32 would be there afterwards, no region line is sent, and the page says how many and which. Nothing is left out silently. | F `RegionMap.h:7-8`; O |

## The plan

Made from what was read, what is wanted, and the ticks. The same for USB and the mesh. REG-33
is for 1.15, which is updated over the mesh only and has no `region def`.

| ID | requirement | evidence |
|---|---|---|
| REG-32 | The repeater's default region is not removed unless the same plan sets another or none. It is then unticked, with the reason. | F `RegionMap.cpp:260-281` leaves the default pointing at nothing; O |
| REG-20 | First `region allowf *` or `region denyf *`, unless the repeater has it so. | F `CommonCLI.cpp:918-933` |
| REG-21 | **Add**: if a wanted region is missing, denies floods, or sits directly under one to be removed, the whole wanted tree as `region def` (REG-30). Then `region put <name>` for each added by hand that is missing or denies floods. | F `CommonCLI.cpp:869-887,981-992` |
| REG-22 | **Free**: each region that stays and sits directly under one to be removed: `region put <name>`, which moves it to the top; then `region denyf <name>` if it denied floods, as `put` allows them. | F `RegionMap.cpp:149-171,260-266`, `CommonCLI.cpp:990` |
| REG-23 | **Remove**: `region remove <name>` for each ticked one, deepest first. | F `RegionMap.cpp:260-266` refuses one with others under it |
| REG-24 | The order is add, free, remove. If everything before removal and everything added are more than 32 together, it is free, remove, add, and *free* then includes the wanted ones. | O; F `RegionMap.cpp:162` |
| REG-25 | Then SET-26, only if it differs from what was read. | F `CommonCLI.cpp:957-977`; it saves the table, so it comes after the changes |
| REG-26 | Last `region save`, only if there is another line. A repeater that is right gets no region line. | F `CommonCLI.cpp:913-917` |
| REG-27 | A region's parent alone is never a reason to send. | F `RegionMap.cpp:190-206`: forwarding never reads it |
| REG-28 | No region the place wants, and that was there with floods allowed, is missing or denied at any point on the way. | S |
| REG-29 | After `region save` the regions are read again, the one read-back kept. On the done screen one line says they match the plan, or the difference is listed (what is missing, what is still there) and any further region not fitting, now visible, is offered as REG-14 says. | O |

| ID | `region def` | evidence |
|---|---|---|
| REG-30 | The wanted regions in order, parents before what hangs under them, separated by a space. Each hangs under the one before it. Where the next hangs elsewhere, `\|` and that parent's name follow (`\|*` for the top). | F `CommonCLI.cpp:857-905` |
| REG-33 | On 1.15, in place of `region def`: `region put <name> <parent>`, without the parent at the top, for each wanted region that is missing, denies floods or sits directly under one to be removed; and before it, each region it hangs under that does not sit where the plan has it. Broad to narrow. | F `CommonCLI.cpp:971-983@repeater-v1.15.0`; S: without the second part two regions could end up under each other. On 1.15 a parent is found by name prefix, a complete name first (`RegionMap.cpp` `findByNamePrefix`, CommonCLI `put`), while `put` and `remove` find the region itself by its whole name (`findByName`): so `eu` and `europe`, parents before children, are safe, as they are in `region def` (`CommonCLI.cpp:857-905@repeater-v1.18.0`). |
| REG-31 | Where a line would be too long, the next token starts a new `region def`. Every one starts at the top, so a later line begins with the first wanted region, `\|` and the parent it goes on under, unless that is the top. | F `CommonCLI.cpp:899`; S |

### Example

Set up at Bryggen with default region `no-vest`, and `my-club` put by hand under `no-bergen`
with floods denied. Now at Oslo, 59.9139, 10.7522. Offered, all ticked: `no-vest`, `no-46`, `no-4601`,
`no-4627`, `no-bergen`, `bgo`. Staying: `my-club`.

```
region def europe eu|europe no no-ost|no no-03|no no-32|no no-33|no-03 no-0301|no no-oslo|no osl
region put my-club
region denyf my-club
region remove no-4601
region remove no-4627
region remove no-vest
region remove no-46
region remove no-bergen
region remove bgo
region default no
region save
```

A second look sends nothing.

What is offered elsewhere, from the default limits:

| set up at | now at | ticked | not ticked |
|---|---|---|---|
| 60.3975, 5.3245 Bergen | 60.6280, 6.4150 Voss | `bgo` | `no-4601`, `no-4627`, `no-bergen` |
| 59.7440, 10.2045 Drammen | 59.9139, 10.7522 Oslo | `trf` | `no-39`, `no-3301`, `no-3312`, `no-drammen` |
| 55.6050, 13.0038 Malmö | 55.6761, 12.5683 Copenhagen | `se-malmo`, `se-lund` | `se1280`, `se1231`, `se1262` |
| 55.40, 10.39 Odense | 55.6761, 12.5683 Copenhagen | `dk-fyn-odense`, `dk-fyn`, `dk5`, `dk50`, `dk52`, `dk53`, `dk54`, `dk500`, `dk5000`, `ode` | |

### Tested

On a simulated region table made from the firmware source, whose region commands are the same at
1.16.0, 1.17.1 and 1.18.0: 42,000 repeaters set up at random elsewhere, with random nesting,
flags, regions of their own and full tables, then planned for a random place in the three
countries. *Unproven on hardware.*

- Wherever every line was accepted: every wanted region there and allowed, every other
  unchanged, and nothing wanted lost on the way.
- In 7 a ticked region was left, each one that the firmware's replies do not show at all
  (REG-05).
- 857 (2 %) stopped at a refused line, every one on a repeater with regions its replies do
  not show. Nothing of that plan had been saved.
- The form for 1.15 was run the same way on 8,000, with the same outcome.
- That was the throwaway engine. The site's own code is run on 1,000 of each with every check of the
  code, on a table made anew from the source, `test/firmware.ts`, also with regions added by hand and
  ticked by hand, other scripts and names with `#`: 51 of each stopped at a refused line, every one on a
  repeater whose replies may lack regions (REG-05), and with nothing saved. Of every other, each
  region that the replies show is as it should be.
