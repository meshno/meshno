# 02 Regions

From a coordinate to a place: its country, the regions it carries, and what it is called. What a
country file holds is chapter 03, what is sent to a repeater is chapter 04, and channels are
chapter 09. Examples are from the three countries with the default limits.

Evidence: **O** a decision of the project. **M** tried with a throwaway engine at 15,000 places, weighted towards
borders and coasts. **F** firmware at `repeater-v1.18.0`. M used older shapes, which nothing is built
from: examples and counts are worked out again on the new data (CTRY-79).

## Words

| word | is |
|---|---|
| zone | something a country divides itself into: an area, a point, or a group of zones |
| level | a kind of zone, in the country's own word; levels are ordered broad to narrow |
| group of a zone | a zone named in its `in`, and the groups of that one |
| home area | the area of the place level that the place belongs to |
| region | a name on a repeater: the country's, an `always` region's, or a zone's through its level's `tag` |
| limit | a distance of a join rule, or the border limit |

## Where a place is

| ID | requirement | evidence |
|---|---|---|
| ZONE-01 | A coordinate is the only input about place, for a repeater and for a companion alike. One beyond 90 or 180 degrees is refused. | O |
| ZONE-02 | If an area of a country's place level holds the place, it is in that country, and that area is its home area. | O; M |
| ZONE-03 | Else, if a country's territory holds it, it is in that country, and its home area is the nearest one of the place level, however far; of areas as near to within a millimetre, the first in the data. | O; M |
| ZONE-04 | Else, if an area of any country's place level is within that country's `gapKm`, it is in the country of the nearest, and that is its home area. | O; M |
| ZONE-05 | Else it is refused, with the supported countries named. Nothing is suggested for it: no region, radio value, name or channel. | O |
| ZONE-06 | If two countries' areas, or two territories, hold a place, it is in the one that comes first in the index. | O; M: 1 of 40,000 random places |
| ZONE-07 | A hole in an area is not in it. An area may run past longitude 180. | O; tested with an invented country |
| ZONE-08 | Distances are in kilometres on a globe of radius 6371.0088. To a point: the great circle. To an area: 0 inside it, else to the nearest edge, with the edge straight in longitude and latitude and longitude scaled by the cosine of the place's latitude. | O |
| ZONE-09 | Recorded places (vectors) are taken from the new data (CTRY-78), and are not within 0.5 % of a limit or of an equal distance to two zones. | O |

London 51.5, -0.12, Helsinki 60.17, 24.94 and 57, 3 in the North Sea are refused.

## Zones

| ID | requirement | evidence |
|---|---|---|
| ZONE-10 | A zone has a code, unique on its level, a name, and either an area, a point, or neither. It may have other names, and list the groups it is in. | O |
| ZONE-11 | A zone may be in any number of groups, on any level. Nesting and overlap are the same thing. | O |
| ZONE-12 | A level marked `overlaps` may have several areas around one place. On another level only the home area is. Around it are also the groups of all these, on any level. | O; M |
| ZONE-13 | The region name of a zone is its level's `tag` with `{code}` replaced by its code. A level whose `tag` is null gives no region. | O |
| ZONE-14 | No country, language, level name or channel appears in code. | O |

## What a place carries

| ID | rule | the place carries the zone when | evidence |
|---|---|---|---|
| ZONE-20 | `inside` | its area is around the place (ZONE-12), or it is a group of such a zone | O; M |
| ZONE-21 | `near` | its limit is above 0, and the zone is within it. The distance to a zone without an area is that to the nearest of what is in it, and nothing is looked for in a zone that has an area: what is in that may reach past it, as a postcode does past a kommune | O; M |
| ZONE-22 | `radius` | its limit is above 0, and the zone's point is within it | O; M |
| ZONE-23 | `nearest` | its point is the nearest on the level, one only | O; M |
| ZONE-24 | `beside` | its limit is above 0, and a member of it on the level `of` has a border within it of the border of an area of that level that the place is in | O; M |

| ID | requirement | evidence |
|---|---|---|
| ZONE-25 | These five rules are the only ones. A level carries a zone if any of its rules does. | O |
| ZONE-26 | A place carries, in this order: the country's `always` regions; the country; each level's zones, the levels in order; then what it carries across borders (ZONE-40). | O; M |
| ZONE-27 | Within a level: zones it is inside that have no point first, in the order of the data; then the others by distance, the nearest first: to its point for one it is inside, else by the rule that gives the least. | M |
| ZONE-28 | No region is listed twice. | M |
| ZONE-29 | A region hangs under the zone of its level's `parent` that it is in, if the place carries that; else under the country. The country hangs under its `parent`, an `always` region under its own, or at the top. | O; M |
| ZONE-30 | What a region hangs under comes before it in the order. | M |
| ZONE-31 | The parent has no part in which messages are passed on. | F `src/helpers/RegionMap.cpp:190-206` |
| ZONE-32 | A repeater that moves, and a place that changes, is worked out anew. | O |
| ZONE-33 | Every carried region says why: its level, and inside, neighbour with the distance, distance to the point, or the closest. | O |

Bryggen in Bergen, 60.3975, 5.3245: `europe`, `eu` under `europe`, `no` under `europe`, then under `no`: `no-vest`,
`no-46`, with `no-4601` and `no-4627` (neighbour, 4.2 km) under `no-46`, then `no-bergen`, `bgo`.

Stockholm, 59.3293, 18.0686: `europe`, `eu` under `europe`, `se` under `europe`, `se01` under `se`, then under `se01`:
`se0180`, `se0182`, `se0184`, `se0186`; and under `se`: `se-stockholm`, `bma`.

## Across a border

| ID | requirement | evidence |
|---|---|---|
| ZONE-40 | A place carries another supported country when an area of that country's place level is within the border limit. | O; M |
| ZONE-41 | Of it, it carries the country's region and, on the levels in its `abroad`, each zone that is within the border limit and within that level's `near` limit, if it has one. The nearest comes first on each level. A level whose `near` limit is 0 gives none. | O; M |
| ZONE-42 | Several countries come in order of distance. Each has its own order and parents (ZONE-29). | O; M |
| ZONE-43 | The border limit is that of the country across, unless the user has changed it. A place in a country whose own is 0 carries nothing across, whatever the user changes. The border limit shown is the place's own country's. | O; M |
| ZONE-44 | If the country across hangs under a region the place does not carry, it is put at the top. | O; cannot happen with the three countries |

Malmö, 55.6050, 13.0038, after its own: `dk` under `europe`, then `oresund`, `dk-kbh`, `dk-sjl` under `dk`.
`oresund` is new with the new data: meshguide.dk draws it over Malmö.

## Limits

| ID | requirement | evidence |
|---|---|---|
| ZONE-50 | The user can change, for one device: each level's limit that the country names; the border limit; and the named limits of a country across the border, on the levels it gives across, while one is in reach. | O |
| ZONE-51 | 0 turns a limit off. The highest is the level's own, else the one in the defaults. | O; M |
| ZONE-52 | Above `warnAbove` times its default, a limit is advised against, in words, with what it adds shown on the map. | O |
| ZONE-53 | Changing a limit shows what it takes in. | O |
| ZONE-54 | Limits belong to one device. Another starts from the defaults. | O |
| ZONE-55 | A limit's name and explanation are the country's. | O |
| ZONE-56 | Recommended regions are not switched off one by one. Others are added by hand (REG-17). | O |

## Airports

| ID | requirement | evidence |
|---|---|---|
| ZONE-60 | Airports are one list for every country, with those that have closed kept as retired. One that was listed and is still open stays, also where it is no longer the nearest anywhere. | O |
| ZONE-61 | On a level that takes its zones from that list, a place carries the code of exactly one: the closest open one, in any country, supported or not. | O; M |
| ZONE-62 | A retired code is never given to a place. It is recognised on a repeater (REG-12). | O |

Haparanda, 65.84, 24.13, carries `kem`, which is in Finland.

## Loading

| ID | requirement | evidence |
|---|---|---|
| ZONE-65 | The index has each country's names, a box that holds its areas and territory, and its `reach`: the larger of its gap and its border limit, in km. Only a country whose box holds the place, or is within its `reach` or the user's border limit of it, is loaded. | O; M: the same answer as loading all |
| ZONE-66 | Nothing of a country is loaded before a place could need it, except as REG-16 says, and for REG-17's check of a name added by hand or in a link. | O |
| ZONE-67 | A country is added or removed by its files and its line in the index. No other file changes but the list of airports and its record, which are made again for it, and no other country's answer changes. | O |
| ZONE-68 | While files are loading, the page says so and shows no partial answer. | O |

## Too many

| ID | requirement | evidence |
|---|---|---|
| ZONE-70 | With the default limits, no sampled place in any country carries more than 24 of the 32 regions that a repeater holds. The build samples at least 2,000 places in each country. | O; M: 17 is the most. The new data, at 6,000 places and more: Norway 16, Sweden 17, Denmark 18 |
| ZONE-71 | If the regions of a place, with those added by hand, are more than 32, the user sees it at once, before sending. What then happens is REG-18. | O |

## What a region name is

| ID | requirement | evidence |
|---|---|---|
| ZONE-75 | Any region name that a country, an `always` list, a zone or the airports give is shown with its level and name, also when the place does not carry it. | O |
| ZONE-76 | Another name is shown as it is, as added by someone. | O |

## Finding a place

| ID | requirement | evidence |
|---|---|---|
| ZONE-80 | The user finds a place by typing, by the map, or by the device's own position. | O |
| ZONE-81 | Typed: a place from a supported country's list of towns, villages and districts; a zone of a level that the country makes searchable, by its code or name; or a coordinate. | O |
| ZONE-82 | Text is compared in lower case, with the letters in the defaults' and the countries' tables replaced and other accents removed. `tromso` finds Tromsø. | O |
| ZONE-83 | A place's other official names find it too. | O |
| ZONE-84 | Text matches at the start of a name, or of a word in it. | O |
| ZONE-85 | Matches at the start of a name come first. Then by the place's rank in the list, towns before villages before districts. One with the same name at the same place is shown once. Each says where it is (CTRY-40). The zones of a searchable level of one name, found by that name, are one result, which says how many they are in the level's `label` (`55 postcodes`), and is the place of that name where there is one; a zone found by its code is its own. | O |
| ZONE-86 | A code that is typed whole gives that zone first. Followed by text, as on a letter (`5014 Bergen`), it gives that zone. | O |
| ZONE-87 | A coordinate is latitude, then longitude, in degrees, with a point or a comma as decimal sign, separated by a comma, a semicolon or a space. | O |
| ZONE-88 | A coordinate outside every country is refused as ZONE-05 says. Nothing found says so. | O |
| ZONE-89 | What the user types is not sent anywhere. | O |
