# 09 Channels

Which channels a place is offered, what they are called, and how they reach the MeshCore app.
Channels are for companions and are never sent to a repeater. Evidence as in chapter 02; **F**
also at `companion-v1.18.0`.

## Which

| ID | kind | gives | evidence |
|---|---|---|---|
| CHAN-01 | `region` | the channel, scoped to that region, where the place carries it. With null: always, without a region | O; M |
| CHAN-02 | `firstOf` | the channel, scoped to the first of those regions that the place carries | O; M |
| CHAN-03 | `yourOwn` | the channel, scoped to the first region of that level that is not a neighbour's | O; M |
| CHAN-04 | `every` | one channel for each region of that level that the place carries and that has a channel name | O; M |

| ID | requirement | evidence |
|---|---|---|
| CHAN-05 | The order is the country's list, an `every` taking its place in it with the regions that are not neighbours'; then the neighbours' of each `every`, in the order of the list; then those across a border (CHAN-07). | O; M |
| CHAN-06 | A channel is offered only where its region is carried. | O; M |
| CHAN-07 | Of a country across a border: its own channel, the first it lists for its country's region; then one for each of its regions the place carries, being the one listed for that region, else the name that `every` gives it. Its `firstOf` and `yourOwn` channels are not offered. | O; M |
| CHAN-08 | A name is offered once. If two would have it, it is the broader region's, a level marked `prefer` before all; the place's own before one across a border. | O; M |
| CHAN-09 | Each shows its name, its region, and in one line what it is: the country's note, for a neighbour `neighbour, 4 km away` (whole km, at least 1), and, for a channel scoped by where the user is, after a `;` the country's advice for visitors, short (`add it again from here in another landsdel`). | O |
| CHAN-10 | Airports have no channels. | O; M |

| place | offered |
|---|---|
| 60.3975, 5.3245 Bergen | `#europe` `europe`, `#norge` `no`, `#vestlandet` `no-vest`, `#vestland` `no-46`, `#bergen` `no-bergen`, `#test` `no-vest`, `#bot` `no-vest`, `#askoy` `no-4627` |
| 59.9139, 10.7522 Oslo | `#europe` `europe`, `#norge` `no`, `#ostlandet` `no-ost`, `#oslo` `no-oslo`, `#test` `no-ost`, `#bot` `no-ost`, `#akershus` `no-32`, `#buskerud` `no-33` |
| 55.6050, 13.0038 Malmö | `#europe` `europe`, `#sverige` `se`, `#skane` `se12`, `#malmo` `se-malmo`, `#lund` `se-lund`, `#test` `se12`, `#bot` `se12`, `#burlov` `se1231`, `#lomma` `se1262`, `#danmark` `dk`, `#oresund` `oresund`, `#dk-kbh` `dk-kbh`, `#dk-sjaelland` `dk-sjl` |
| 55.40, 10.39 Odense | `#europe` `europe`, `#danmark` `dk`, `#dk` `dk`, `#test` `dk-fyn`, `#ping` `dk-fyn`, `#dk-fyn` `dk-fyn`, `#dk-fyn-odense` `dk-fyn-odense` |

Malmö carries Denmark's `oresund`, at 0 km, on the new data, so CHAN-07 offers `#oresund` (CTRY-79).
A neighbour is a region carried as one (ZONE-33's `near`); a city carried by its radius is not. A
`firstOf` may give a neighbour, with its distance: CHAN-03 leaves neighbours out, CHAN-02 does not.

## One name, one region

| ID | requirement | evidence |
|---|---|---|
| CHAN-20 | A channel name belongs to one region in the whole site. Only `firstOf` and `yourOwn` channels have a region that depends on the place. | O; M |
| CHAN-21 | Names are made when the site is built, by these rules, and recorded. None is settled by hand. | O |
| CHAN-22 | A name that a country lists itself is that channel's, before any made name. A region with a channel listed for it gets no other. | O; M |
| CHAN-23 | An area has no name of its own if it is in a point zone of the same name, spelt as CHAN-30, on an `every` level. The point zone's channel serves both, and is offered inside either: the area holds the point zone as its group, so a place in it carries the city beyond its radius (ZONE-20). | O; M |
| CHAN-24 | A zone with the same name as its group, and the only one in it, has none. The group's channel serves both; if CHAN-23 gives the zone's to a point zone, that one serves all three. | O; M |
| CHAN-25 | Every other region of an `every` level takes the first of these that it gets: its name; its official full name, or where the data has none its name and the level's word; its name and that of the first group above it that has no point and is on an `every` level; its name and the country's id; its region name. | O; M |
| CHAN-26 | The five are gone through for all regions together, one after the other. A name already taken is not given. One that several want goes to the one that ranks first: a level marked `prefer`, then broad before narrow. Between equals nobody gets it, and it stays taken. | O; M |
| CHAN-27 | A name over 31 bytes with its `#` is skipped. | F `src/helpers/ChannelDetails.h:8` |
| CHAN-28 | A recorded name stays its region's, whatever is added. If CHAN-23 or CHAN-24 later gives the region's channel to another, the recorded name passes to that one. | O; M |
| CHAN-29 | The names do not depend on the order of the files or of the zones in them. | M, 2,000 invented sets |
| CHAN-30 | A name is spelt in lower case, with the letters of the defaults' table replaced, other accents removed, every run of anything but `a` to `z` and `0` to `9` made one `-`, and none at the ends. | O; M |
| CHAN-31 | The level's word is its label in the country's first language, else in English. | O |
| CHAN-32 | The regions a repeater carries are not changed by any of this. | O |

`#oslo` is `no-oslo`'s, and Oslo kommune and fylke have none. `#stockholm` is `se-stockholm`'s and
`#stockholms-lan` is `se01`'s. `#gotland` is `se09`'s, and its only kommun has none. `#lund` is
`se-lund`'s and Norway's Lund has `#lund-kommune`. Herøy is `#heroy-nordland` and
`#heroy-more-og-romsdal`. 1,015 regions have a name, and 51 have another's.

Where the text leaves it open, so that no order decides (CHAN-29): a zone's group, in CHAN-24 and the
third of CHAN-25, is the one on the nearest broader `every` level that has no points, and a zone in
several there has none. A zone in several point zones of its name is served by none of them. A chain of
one name, as a zone in its group in theirs, ends at the broadest. A region's own recorded name comes
before one passed to it, and a name a country lists is never taken from the record.

## Codes

| ID | requirement | evidence |
|---|---|---|
| CHAN-40 | A channel's key is the first 16 bytes of the SHA-256 of its name with `#`, in UTF-8. | F `docs/companion_protocol.md:466` |
| CHAN-41 | Its link is `meshcore://channel/add?name=<name>&secret=<key>`, with the name with `#`, URL-encoded (`%23`), and the key as 32 lower-case hex digits. | F `docs/qr_codes.md:5-19` |
| CHAN-42 | With a region, `&region_scope=<region>`, URL-encoded, follows. | F `docs/qr_codes.md:18-19`, from version 1.47.0 of the app |
| CHAN-43 | The user can leave regions out, for all channels at once. It is the same channel with the same key. The choice is in, at first. | O |
| CHAN-44 | A channel whose region is null never has `region_scope`. | O |
| CHAN-45 | Each channel has its link, to open in the app, and a code of it to scan, with a margin of at least four modules, in dark on light in every theme. | O margin and colours |
| CHAN-46 | The code is made in the browser. | O |
| CHAN-47 | The area the channel's region covers is drawn beside its code, where regions are in. | O |
| CHAN-48 | Before regions are set up in a companion, the page explains, in five steps: set the radio to the country's settings (CHAN-49); see that the repeaters around carry them, and add the default region from what they answer, which may take a couple of tries, none found meaning likely no repeater with regions in reach; make it the companion's default region, only where they carry it; add the channels; and the way back, first clearing the default region, then a channel's scope. The default region is the country's (CTRY-65) for the place; where it is none, step 2 says to leave it empty. Regions and channels named are the place's. It informs and does not stop the user. | O; F `MyMesh.cpp:503-512`, companion 1.15 and later |
| CHAN-49 | The page says which radio settings a companion needs, by the country's name for them. | O |

`#test` has the key `9cd8fcf22a47333b591d96a2b848b73f`, as MeshCore's documentation says. `#bergen`:
`1ca824b46cd39bf4059f2fdf2f2b51fd`.

`meshcore://channel/add?name=%23bergen&secret=1ca824b46cd39bf4059f2fdf2f2b51fd&region_scope=no-bergen`

## When the user moves

| ID | requirement | evidence |
|---|---|---|
| CHAN-50 | Channels already added stay. The page says that a channel scoped by where the user is must be added again to follow. | O |
| CHAN-51 | The place of a companion is never sent anywhere or put on a repeater. | O |
