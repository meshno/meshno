# 05 Links and routes

The address holds the plan: the place, the name, and what the user has changed. Evidence as in
chapter 04; **V** the earlier site's own code for its links.

## Reading values

| ID | requirement | evidence |
|---|---|---|
| LINK-01 | Every value in a link, an earlier link included, is checked when it is read, before anything uses it: settings against chapter 04 (SET-03), the place and limits against chapter 02, and the rest against this chapter. | O |
| LINK-02 | Values are checked after decoding, so a control character is found however it was written (`%0D`, `%0A`, `%00`, `%7F`). | O; SET-04 |
| LINK-03 | A link with a value that fails is refused whole: the start page opens with a plain message that names the key if it is known, never the value, and none of its values is kept. The address is replaced by an empty one; with a plan open, that stays and its address is put back. A place outside every country is told as ZONE-05 says. | O: nothing is half read |
| LINK-04 | Text that cannot be decoded is a value that fails. | O |
| LINK-05 | The check does not replace the one before sending (USB-09). | O |

## The address

| ID | requirement | evidence |
|---|---|---|
| LINK-10 | Everything a link holds is after `#`, so it reaches no server. What stands before `#` says nothing of the place or the plan, but for a region or level that the user pressed on `Countries` (UI-92). There the address has no `#`, so that a link to a region does not tell of the plan under it; the page keeps the plan, but not over a reload. | O (2026-12-29) |
| LINK-11 | Once there is a place, the address always holds it, shared on air or not, except in an update. Changes replace the part after `#` and add nothing to the history, so that moving the pin leaves no trail there; only a step adds an entry (UI-21), which holds the plan as it was when it was left. A browser may keep an address it opened all the same, so nothing says that a password is gone from it. | O |
| LINK-12 | Where the place is put, the page says that the address holds it, and that sharing the link shares the place. | O |
| LINK-13 | Never in a link: a password, owner info, a key, the delays, frequency, bandwidth, spreading factor, anything read from a repeater or a companion over USB or the mesh, or an answer given during a run (USB-28, USB-47). An update over the mesh has only LINK-14. | O; MESH-24 |
| LINK-14 | Without a place the address is empty, which is no link, or `#link=1&task=<task>` alone. The site uses `#` for nothing else. | O |
| LINK-15 | Opening a link sends nothing. One with a `step` opens past the screens before it, as whoever shared it had gone through them; what a link never holds (LINK-13) is asked for there as always. | O (2026-12-29) |
| LINK-16 | While something is connected or being sent (USB-38, MESH-14, MESH-114), a changed address is read only after the user has confirmed leaving. If not, the address is put back. | O |

## Format

`#link=1&task=repeater&name=Skuteviken&floodMax=32&limit.no.kommune=10&at=60.39750_5.32450`

| ID | requirement | evidence |
|---|---|---|
| LINK-20 | `key=value` joined by `&`. `link`, the version, is first, `task` is always there, and `at` is last, without which no other key may stand. The order between is free. Keys are read as they stand, and only values are decoded. | O |
| LINK-21 | Values are UTF-8, percent-encoded, and decoded once. A space is `%20`; `+` is a plus. What is written has none of `,!'()*`, at which some apps end a link in a text. | O (2026-12-29) |
| LINK-22 | `at` is the latitude and longitude, joined by `_`, or by a comma as links were until 2026-12-29, each with exactly five decimals. So a link cut anywhere after the task fails. | O |
| LINK-23 | A key that is not known, stands twice or does not belong to the task fails, and so does an empty value, except `name`'s, and a link of more than 8000 characters. | O |
| LINK-24 | A version above 1 is refused, saying that the link is from a newer site. Another fails. | O |
| LINK-25 | Only what the user has changed is written, and only if valid. What a link holds is the user's when it is opened (SET-02), even if it is what is recommended. The rest is worked out from the place when the link is opened, with the values recommended then (SET-01). | O |
| LINK-26 | If the data for checking a link cannot be loaded, it is neither opened nor refused: the page says so and offers to try again. | O |

| key | value | task | evidence |
|---|---|---|---|
| `task` | `repeater`, `companion`, `update` | | O |
| `step` | `name`, `regions` or `send`: the screen it opens on (UI-25), written while that one is open | repeater | O (2026-12-29) |
| `name` | the place part that the user typed (CTRY-54), as SET-04 and SET-52. Empty: none typed yet, which opens and is asked for (CTRY-55). A whole name that is too long is told as CTRY-55 says and does not refuse the link, as it depends on the place | repeater | O |
| `codingRate`, `dutyCycle`, `txPower`, `agcResetInterval`, `femRxGain`, `rxGain`, `pathHashMode`, `loopDetect`, `multiAcks`, `floodMax`, `floodMaxAdvert`, `advertInterval`, `unscoped`, `unscopedHops`, `powerSaving` | *valid* in chapter 04, offered or not; `none` for not sent | repeater | SET-10 to SET-28 |
| `floodAdvertHours` | hours, or `key` | repeater | SET-23 |
| `defaultRegion` | `none`, `country`, or text in the form of a level's id; one that the place's country does not mark `default` is told as SET-33 says | repeater | SET-26, SET-33 |
| `sharePosition` | `pin`, `gps`, `no` | repeater | SET-56 |
| `regions` | names added by hand, joined by `.`, or by commas as before, each once and as REG-17. Whether the repeater has one is checked when it is read | repeater | REG-17 |
| `limit.<country>.<level>` | km, as SET-05, 0 to the highest; a limit that country names, of the place's country or one it carries across the border, at the link's border limit. Others are not written | repeater, companion | ZONE-50, ZONE-51 |
| `limit.border` | the same, for the border limit | repeater, companion | ZONE-43 |
| `channelRegions` | `out` | companion | CHAN-43 |
| `at` | the place | repeater, companion | ZONE-01 |

A link is for one device, so it holds limits (ZONE-54). The page a link opens on, and the routes of
other pages and languages, are chapter 11's.

## Earlier links

What does not begin with `link=` is an earlier link: fields joined by `~`, each a one-character key
and its value. One that begins with `at=`, or has `&at=`, is from a preview, and refused with that reason. An empty field is passed over.

| ID | requirement | evidence |
|---|---|---|
| LINK-30 | `g`, `a` (passwords) and `o` (owner info) are dropped, and the address replaced by one without them, before anything else: before LINK-16 asks, and before anything is checked or loaded. The page says that the link itself still holds them. | O |
| LINK-31 | Then every field is checked. One that is not below, stands twice or fails refuses the link (LINK-03), where the earlier site left it out. | O |
| LINK-32 | A key left out has the value below, whatever is recommended now, so that the link means what it meant, as near as chapter 04 can: where the earlier site left a repeater's position or default region as it was, they are now 0, 0 and none, and the page says so. | O; V |
| LINK-33 | The page says that the link was converted, and names what was dropped, but not a left-out value that had nowhere to go. The address becomes the new one. | O: nothing is dropped silently |
| LINK-34 | Text has `+` for a space, and is percent-encoded. | V |
| LINK-35 | A limit goes to the level that the country file marks with that number as `earlier`, in the place's country and in each it carries across the border, and a default region to that of the place's country. Where none has it, the limit is dropped, and the default region is none. | V; ZONE-14 |
| LINK-36 | `v0`, `v1` or `v2` alone, after LINK-30, opens that task, as recommended now. Any other link without a place is refused. | V |
| LINK-37 | The other task's keys are checked and dropped: the repeater's in a companion's link, named together, and `s` in a repeater's. | V |

| key | becomes | left out |
|---|---|---|
| `@` | the place: eight base64url digits, four for latitude − 57 and four for longitude − 3, each in 1/100,000 degree as a signed 24-bit number. Four more digits, a typed postcode, are dropped | `$` |
| `$` | the place of a companion, the same; dropped if there is `@` | |
| `V` | only `1`; others as LINK-24 | 1 |
| `v` | task: 0 repeater, 1 companion. 2, update, only alone | 0 |
| `n` / `N` | the typed place part, empty or not; with `N`, the suggestion, and the page says that the name may differ. Both together fail | the suggestion |
| `c` | coding rate: 0 to 3 for 5 to 8 | 5 |
| `h` | path hash: 0, 1, 2 | recommended |
| `l` | loop detection: 0 minimal, 1 moderate, 2 strict | minimal |
| `d` | default region: 0 the country, 1 to 4 the level of that number, 5 none | none |
| `L` | position: 1 pin, 2 GPS, 0 and 3 not at all | not at all |
| `u` | without a region: 0 pass, 1 limit, 2 drop | limit |
| `U` | their hop limit | 4 |
| `P` | power saving: 0 on, 1 off | on |
| `X` | front-end gain: 0 on, 1 off | not sent |
| `G` | gain reset | not sent |
| `m` | double acknowledgements, 1; no value | 0 |
| `t` `D` `M` `B` | power, duty cycle, hop limits of all floods and of adverts | 22, 10, 64, 8 |
| `A` `F` | zero-hop adverts; flood adverts, or `auto` for by key | 240; 72 |
| `1` `2` `3` `4` `7` | the limit of the level of that number | 50, 25, 0, 25, 2 |
| `5` | the border limit | 0 |
| `s` | regions out of channels; no value | in |
| `R` | regions added by hand, joined by commas | none |
| `f` `p` `z` `6` | firmware, timing, step, whole municipality as city area: one digit, dropped | |

An invented earlier link, and what it becomes:

`#@BS8mA4wC~c3~L1~U6~A0~Fauto~G4~X1~35~525~gx~nSkuteviken`

`#link=1&task=repeater&name=Skuteviken&codingRate=8&dutyCycle=10&txPower=22&agcResetInterval=4&femRxGain=off&loopDetect=minimal&multiAcks=0&floodMax=64&floodMaxAdvert=8&advertInterval=0&floodAdvertHours=key&unscoped=limit&unscopedHops=6&defaultRegion=none&powerSaving=on&sharePosition=pin&limit.no.landsdel=50&limit.no.fylke=25&limit.no.kommune=5&limit.no.by=25&limit.border=25&at=60.39750_5.32450`

The password `g` is named as dropped.

Refused though the earlier site wrote them: `M0` and `U0` (SET-20, SET-25), an empty `t`, a limit
above today's highest, and `null`. These are tests, as is the message.
