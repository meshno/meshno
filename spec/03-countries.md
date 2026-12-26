# 03 Countries

What a country file says and what is done with it. The files are `countries/*.json`, their
schema is `countries/country.schema.json`, and the defaults are `countries/defaults.json`, which also holds `area`: `name`, all the site's countries together (`the Nordics`), said on the start as `MeshCore node configurator for the Nordics`, and `levels`, the countries' own levels said in their words (`kommuner, fylker, län, landsdeler and maakunnat`), said in the start's introduction; each in every language there is. A new country's levels are added there. What is
generated for a country is in its folder there. Evidence as in chapter 02.

## A country file

| ID | requirement | evidence |
|---|---|---|
| CTRY-01 | A country is data only. It never carries code. | O |
| CTRY-02 | A text is in English at least. It is shown in the reader's language, else in English. | O, schema |
| CTRY-03 | A setting or distance it gives has a value and a source, and may say why. It replaces the default whole. | O |
| CTRY-04 | It must give frequency, bandwidth, spreading factor, duty cycle, and what they are held to (`radio`). | O |
| CTRY-05 | `radio` gives the settings' name, the band, the highest duty cycle and the highest radiated power. Where one is null nothing is known, and nothing is warned about it. | O, schema; O |
| CTRY-06 | The page can say of every setting what its value is, whether it is the default's or the country's, its source and why. | O |
| CTRY-07 | A level that gives regions says in a sentence what it is. | O, schema |
| CTRY-08 | The country's summary, who agreed on it, when it was last reviewed, and its community's links are shown, and what each dataset's licence demands is met where the data is shown. A dataset's `credit` is shown; one without is recorded and not shown. | O |

## Checks

The build stops if one of these does not hold. Each is tested with a file that breaks it, but CTRY-23,
which is looked at by eye, and CTRY-16's channel names, which the build makes and records (CHAN-21).

| ID | requirement | evidence |
|---|---|---|
| CTRY-10 | The file is valid against the schema. Nothing it does not know is allowed. | O |
| CTRY-11 | Every level that is named, in `place`, `levels`, `abroad`, `naming`, `search` or `channels`, is a level of the file. Level ids are unique, and none is `none`, `country`, `always`, `place` or `places`. An `earlier` number is on one level only. | O |
| CTRY-12 | A level's `parent` is a broader level. The country's `parent` is in its `always`, and that of an `always` region is before it there. | O |
| CTRY-13 | Every zone in an `in` exists, and none is in itself. Codes are unique on a level. Every zone of the place level has an area, and there is one at least. | O |
| CTRY-14 | A zone on a level with `radius` or `nearest` has a point. | O |
| CTRY-15 | Every region name is 1 to 30 letters, digits, `-` or `$`, as the schema says, and is one region in the whole site, unless it is an `always` region. A `#` in front would make no difference on a repeater (F `src/helpers/RegionMap.cpp:211`). The airports are one list: a code may be given by several countries, but is no other region. | O; F `src/helpers/RegionMap.h:18` |
| CTRY-26 | The index lists every country once, its box holds the country's areas and territory, and its `reach` is as ZONE-65 says. | O |
| CTRY-16 | Every region and channel name is as in a recorded list. A difference is accepted by changing the list. | O |
| CTRY-17 | The resolved settings of every country are as in a recorded list, so that a changed default shows which countries it changes. | O |
| CTRY-18 | A channel's region exists, is not a level, and the other way round. A channel has one of the four kinds and is listed once. | O |
| CTRY-19 | One channel name is not listed by two countries for different regions, nor for a region in one and one that depends on the place in the other. | O |
| CTRY-20 | Values are valid as chapter 04 says (SET-03), and `timing` and `floodAdvertHours` as chapter 08 says (TIME-02, TIME-58). | O |
| CTRY-21 | Every dataset has its source, its licence, a link to that, and what it demands. One without a licence stops the build. | O |
| CTRY-24 | The generated data says for each dataset when it was fetched and how to make it again. | O |
| CTRY-25 | Data under a licence that asks for the same terms is kept in files that hold nothing under another licence, except one that asks for nothing. The generated data says for each such dataset which files it is in, and then every file is in a dataset. A licence is one of those the check knows. | O |
| CTRY-22 | What is wrong is said in plain words, with the country, the place in the file and the value. | O |
| CTRY-27 | Every place of the names for search has a name, a rank from 0 to 4, and a position in the country. | O |
| CTRY-23 | A file holds no personal name, account, address or position of a private operator. | O |

## The data

Every area, territory, border distance and membership is made fresh. The shapes used to try
the model were simplified for another purpose, and nothing is built from them.

| ID | requirement | evidence |
|---|---|---|
| CTRY-70 | Areas, the coast and the territory come from the official source named in `sources`, or for a convention of a community (Denmark's hand-drawn areas and postcode layers) from what that community publishes. Sweden and Denmark have no official source that needs no account and whose terms are clear: theirs come from OpenStreetMap, as do Finland's, whose open official areas are drawn for smaller maps. | O |
| CTRY-71 | They are in longitude and latitude, in degrees, with five decimals. No plane, projection or tile grid is in the data or on the way to it, except where a source is published in one; then it is converted once, at the start. | O |
| CTRY-72 | Against the source at full detail, a place more than 50 m from any border between two areas on land, and more than 200 m from the coast, is in the same area. What makes the data checks this at 10,000 places in each country, half of them within 1 km of a border or coast, and stops if one differs. An islet with no place 200 m from its coast is left out where land of the same area is within 3 km, with any ground of another area in it. | O, to start: where 50 m and 200 m do not fit the budget of 250 kB (README, "Budgets"), what each costs is weighed, and chooses. Norway's fit: areas, territory and zones are 241 kB, and at 75 m and 300 m 15 of 10,000 were wrong. Sweden's fit: 211 kB, and at 75 m and 300 m 12 were wrong. Denmark's fit: 168 kB, and at 75 m and 300 m 25 were wrong |
| CTRY-73 | Areas of one level that share a border share it exactly: no gap and no overlap, unless the level `overlaps`. | O |
| CTRY-74 | No area of the source is left out, and each has the source's code and name. Left out are Svalbard's and Jan Mayen's, 7 of Norway's 3,382 postcodes, as no kommune holds them. | O |
| CTRY-75 | What the areas decide and what the map draws are the same shapes (MAP-11). | O |
| CTRY-76 | Border distances (`beside`) and what is in what by position are worked out from the source at full detail. | O |
| CTRY-77 | A documented command, for Norway two, makes a country's data again from the downloads, with the same result from the same downloads. The data says which downloads, from where, when, and their checksums (CTRY-24). No download needs an account. | O |
| CTRY-78 | The data is made before anything is recorded from it. Recorded places (vectors) are taken from the new data. | O |
| CTRY-79 | The examples in the chapters are worked out on the new data. One that differs from the older shapes' is explained. | O |
| CTRY-82 | Denmark's areas and postcode layers are the shapes meshguide.dk publishes, not simplified, only rounded to the five decimals of CTRY-71. | O |
| CTRY-83 | At each place of `test/meshguide.json` that is in Denmark, MeshNO gives every region that meshguide.dk gives, but `se12`, which is Skåne's and comes across the border. Beyond them it gives only `europe`, `eu`, `dk`, the airport, and regions across a border. The file is meshguide.dk's own answers, by `tools/meshguide.ts`. | O: parity with meshguide.dk, with our airports, borders and delays; the same regions are given, but MeshNO hangs `dk` and `eu` under `europe`, the standard region, where meshguide.dk hangs `dk` under `eu` |
| CTRY-80 | A name list from an official register is used where it fits: its kinds tell towns, villages and districts apart. Else OpenStreetMap's. | O |
| CTRY-84 | From OpenStreetMap: rank 0 `city`; 1 `town`; 2 `village`; 3 `suburb`, `quarter`; 4 `neighbourhood`; no hamlets. Only places drawn as a point. Their name, in Sweden those in Swedish, the Sami languages, Finnish and Meänkieli, in Denmark in Danish, in Finland in Finnish, Swedish and the Sami languages; no old, short or local names. Those of the same name within 2 km once. Sweden: 8,042 places, Denmark: 3,478, Finland: 9,856. | O; of Sweden's 501 drawn as areas 248 have a name that no point has, most of them blocks |
| CTRY-81 | From Norway's register (SSR): rank 0 `By`; 1 `Tettsted`; 2 `Tettbebyggelse`, `Bygdelag (bygd)`; 3 `Bydel`, `Tettsteddel`; 4 `Boligfelt`. Names in public use only, the Norwegian one first, and those of the same name within 2 km once. 6,251 places. | O |

| country | areas | names for search and repeaters | not official, and why |
|---|---|---|---|
| Norway | Kartverket: kommuner, fylker, coast (N100; the more detailed N50 is 5.4 GB, and in Bergen nine of ten of its coast points are within 24 m of N100's, half within 2 m; N100 leaves out small skerries), postcodes | Kartverket, SSR. Of 141 names sampled from the list in use, 112 are there as a settlement, 5 of them as a hamlet (`Grend`), which is not used: all 21 cities, 29 of 30 towns, 18 of 30 villages, 44 of 60 districts | |
| Sweden | OpenStreetMap: kommuner, län, coast, territory. SCB: their names and codes | OpenStreetMap | Lantmäteriet needs an account; its names put villages, farms and cottages under one kind, and districts have none |
| Denmark | OpenStreetMap: kommuner, regioner, coast, territory, and addresses for the postcodes in names. meshguide.dk: hand-drawn areas and postcode layers, whose shapes it took from DAWA: the credit is DAWA's publisher's, in the form its terms ask for | OpenStreetMap | DAGI needs an account; whether the Danish register tells the kinds apart was not to be read |
| Finland | OpenStreetMap: kunnat, maakunnat, coast, territory, with their names and codes; the 308 kunnat have the codes and Finnish names of Statistics Finland (2026-12-24) | OpenStreetMap | Statistics Finland's areas are for maps of 1:1,000,000 and smaller |

### Made by rule

| what | rule |
|---|---|
| Norway's cities | SSB's urban areas (table 04859) with 40,000 residents or more, each town of a joined area; the largest in a fylke that has none, except Akershus, which Oslo's urban area reaches into; and Kirkenes, by hand. The point is the register's, but Porsgrunn's, by hand. A city includes the kommune with its name; Kirkenes has none |
| Norway's landsdeler | the traditional five, by fylke; Sunnmøre, by SSB's economic regions, is in Vestlandet and the rest of Møre og Romsdal in Midt-Norge |
| Norway's names | where a kommune has several official names, the Norwegian one is shown and used for its channel; the others are kept for search. Postcode names, in capitals in the source, get a capital on each word but `i` and `på` |
| Norway's kommuner and postcodes | the land cut at the coast. The sea out to the territorial border is in the territory. A postcode is in the kommuner that it has 1 ha of ground in, or most of it |
| Sweden's cities | SCB's urban areas (table TAB4060, outlines of 2023) with 50,000 residents or more, and every län's seat. Of joined areas, by hand: `Sundsvall och Timrå` is Sundsvall; `Upplands Väsby och Sollentuna` is Stockholm's suburbs and no city. The point is OpenStreetMap's, in a file of its own (CTRY-25). A city includes the kommun with its name; Visby has none |
| Sweden's län | SCB's name without `län` and its `s`; the full name is kept as `full` |
| Sweden's kommuner | OpenStreetMap's, which have to have SCB's codes and names and fill the territory. The land is cut at its coast: Mälaren, Vänern, Vättern and Hjälmaren are in their kommuner, as are the inlets it draws as inland water. Where it draws land on land, 9 known places, it is land; another stops the build |
| Denmark's kommuner | OpenStreetMap's, 98, their land cut at its coast. The name is OpenStreetMap's without `Kommune` and its genitive; the full one is kept as `full`. Land in no kommune, as Ertholmene, is in the territory, and at home in the nearest. A border that crosses itself by 1 m when rounded, near Kolding, is left out; another stops the build |
| Denmark's postcodes in names | OpenStreetMap's addresses, one per postcode in each 100 m, with which 70 % of those in 1000 to 1999, in central Copenhagen, and 99.9 % of the others get their own; a place has the postcode of the nearest, up to 2 km, and beyond that of the nearest area so made. CTRY-72 does not hold for them, as there is no source to hold them against |
| Finland's kunnat | OpenStreetMap's, their land cut at its coast. The name is OpenStreetMap's, which is in the language most speak there: `Raseborg`, not `Raasepori`; the others are kept for search. Pyhäjoki's ground inside Raahe is left out of Raahe by hand, and a kunta is in the maakunta that most of it is in |
| Finland's postcodes in names | Statistics Finland's areas of the year, 3,018, land only; a place at sea has the nearest. Four corners are moved 1 m, where rounding makes a border cross itself |
| Finland's maakunnat | by their ISO 3166-2 number, `fi-18` for Uusimaa, as repeaters there have it on air. Statistics Finland numbers them otherwise: its 18 is Kainuu |
| airports | made by a tool of its own, with its record in `airports.data.json`. OurAirports, with scheduled service and a code, and the nearest somewhere in a country's box or 25 km from it; the region is the code in lower case; heliports left out; those that close are kept as retired |

## Adding and removing

| ID | requirement | evidence |
|---|---|---|
| CTRY-30 | The supported countries are shown, from the index, wherever a place is asked for or refused. | O |
| CTRY-31 | An invented country, outside Europe, across longitude 180, with other letters, another channel and no `always`, is added and removed in the tests without a change to code. No other country's answer changes. | O |
| CTRY-32 | A country for tests is listed with `lab` in the index and shown only when the address has `?lab`. LabLand (`xl`) is one: an invented island in the North Sea, with the bench radio (869.475 MHz, 62.5 kHz, SF 8, CR 8), 1 dBm and power saving off, so that end-to-end runs on real radios need nothing mocked. Its data is `invented` in its record, not downloaded. It is held to every other check. | O |

## What a place is called

| ID | requirement | evidence |
|---|---|---|
| CTRY-40 | A place is described by its country and the names of the levels in `describe`, joined by a comma: the home area's, or the group of it on that level. More about it: the levels in `show`. | O; M |
| CTRY-41 | How exact the pin must be is said by the country's `hint`. | O |
| CTRY-42 | A level with `one` names a place by a single zone: the one whose area is around it, else the nearest. With `among`, only zones in the home area count. | O; M |

Ulriken, 60.3775, 5.3870: "Bergen, Vestland"; more: Vestland, Vestlandet.

## A repeater's name

| ID | requirement | evidence |
|---|---|---|
| CTRY-50 | The name is the template, with `{place}` replaced by the place part and each other `{a}` by the code of the zone that names the place on that level. `{a\|b}` takes the first of them that has one. | O; M |
| CTRY-51 | With `upperCase` the place part is in capitals. | O |
| CTRY-52 | With no place part, the template ends before it, without what separates it. This is shown while one is asked for, and never sent. | M; O |
| CTRY-53 | The place part is suggested from `naming.place`, the first that gives one. `places`: the nearest listed place within `km`, of rank `maxRank` or a lower number, that has none of the names of the zone on the level `notNamed`. A level: the name of the zone that names the place, unless as many as `unlessSharedBy` of its zones have that name. One that would make the name too long (SET-51) is passed over: the next nearest that fits, else the next source. If none fits, the place part is empty. | O; M: 8,982 places, none too long, and none changed that fitted |
| CTRY-54 | The user may type another. What they typed stays when the place moves. | O |
| CTRY-55 | A name the user types that is longer than SET-51 allows is shown with the reason, and sending waits for a shorter one. So it does while the place part is empty, or only spaces: then `set name` is not made, and no block. | O |
| CTRY-56 | The place part is read back out of a running repeater's name by the template: what the template puts in front is recognised for any supported country, and the rest is the place part. A name that does not fit is taken whole. | O; not tried |
| CTRY-57 | The name a firmware build ships with is not taken as a place. | O |
| CTRY-58 | Empty fields show the country's examples. | O |

| place | name | no place part |
|---|---|---|
| 60.3775, 5.3870 Ulriken | `NO-5014 Lægdene` | `NO-5014` |
| 59.9139, 10.7522 Oslo | `NO-0184 Grønland` | `NO-0184` |
| 67.2827, 14.3751 Bodø | `NO-8006 Vestbyen` | `NO-8006` |
| 59.3260, 18.1035 Stockholm | `SE0180-Djurgårdsstaden` | `SE0180` |
| 59.02, 11.335 Strömstad | `SE1486` | `SE1486` |
| 62.4892, 11.1548 Os | `NO-2550` (`Os i Østerdalen` is too long) | `NO-2550` |
| 55.2917, 12.2329 Stevns | `DK_4653_KARISE` (`Store Spjellerup` is too long) | `DK_4653` |
| 55.40, 10.39 Odense | `DK_5000_ODENSE` | `DK_5000` |
| 55.10, 14.70 Bornholm | `DK_3700_RØNNE` | `DK_3700` |

All are worked out on the new data. Sweden's and Denmark's are as before. Ulriken and Oslo differ as the new list of names has no
`Alrekstad` in Bergen and no `Vaterland` in Oslo. Bodø's example is moved: the old one is within 25 m of a
postcode's border.

## The heading of a place without a repeater

| ID | requirement | evidence |
|---|---|---|
| CTRY-60 | The channel page is headed by the first of `naming.heading` that gives a name, as CTRY-53 says for levels. It never shows a coordinate. | O |

60.3775, 5.3870: Bergen. 57.6348, 18.2948: Gotland.

## The default region

| ID | requirement | evidence |
|---|---|---|
| CTRY-65 | The default region may be none, the country, or the place's own region of a level marked `default`: of those it carries there, the first that is not a neighbour's. | O; M |

Bryggen: `no`, `no-vest`, `no-46`, `no-4601`, `no-bergen`. Odense: `dk` only.

## Norway

| | |
|---|---|
| place level | `kommune`; described by kommune and fylke |
| regions | landsdel (inside, or within 50 km), fylke (25), kommune (5), city area (25 of its point, or inside), the closest airport |
| hangs under | kommune under its fylke, the rest under `no`, `no` under `europe` |
| across a border | landsdel, fylke, kommune |
| default region | country, landsdel, fylke, kommune, city area |
| name | `NO-{postnummer\|kommune} {place}`; the postcode's name unless 20 or more share it, else the nearest place within 3 km that is not the kommune's |
| searchable | postcodes |
| settings of its own | only those required |

Its cities, landsdeler and names are made as *Made by rule* says. 357 kommuner, 15 fylker, 5
landsdeler, 22 cities, 3,375 postcodes.

## Sweden

| | |
|---|---|
| place level | `kommun`; described by kommun and län |
| regions | län (inside, or within 25 km), kommun (5), city area (25 of its point, or inside), the closest airport |
| hangs under | kommun under its län, the rest under `se`, `se` under `europe` |
| across a border | län, kommun |
| default region | country, län, kommun, city area |
| name | `SE{kommun}-{place}`; the nearest place within 3 km that is not the kommun's |
| searchable | no codes |
| settings of its own | path hash 2 |

290 kommuner, 21 län, 29 cities.

## Denmark

| | |
|---|---|
| place level | `kommune`, which gives no region; described by kommune and region |
| regions | hand-drawn areas (inside, may overlap), postcodes by one, two, three and four digits where they are drawn (inside; two digits also within 2 km, border to border), the closest airport |
| hangs under | all under `dk`, `dk` under `europe` |
| across a border | hand-drawn areas |
| default region | country |
| name | `DK_{postnummer\|kommune}_{place}`, in capitals; the nearest place of rank 0 to 2 within 3 km, else the nearest of any rank that is not the kommune's |
| searchable | no codes |
| settings of its own | loop detection moderate, 15 hops for messages without a region, guest password `hello` |

98 kommuner, 5 regioner, 39 areas, 204 postcodes with a layer, 1,089 postcodes in names. meshguide.dk's other area, `se12`, is Sweden's: where
it is further than 25 km from Skåne, as on Bornholm, a place does not carry it (O).

## Finland

| | |
|---|---|
| place level | `kunta`; described by kunta and maakunta |
| regions | maakunta (inside, or within 25 km), kunta (5), the closest airport |
| hangs under | kunta under its maakunta, the rest under `fi`, `fi` under `europe` |
| across a border | maakunta, kunta |
| default region | country, maakunta, kunta |
| name | `FI-{postinumero\|kunta} {place}`; the nearest place within 3 km that is not the kunta's |
| searchable | postcodes |
| settings of its own | loop detection moderate |

308 kunnat, 19 maakunnat, 3,018 postcodes. `fi`, the radio settings and loop detection are meshcore.fi's. The regions
below `fi` are the owner's choice (2026-12-24), made as Norway's are, and not yet agreed in Finland. What
is in use was read from corescope.meshcore.fi that day: `fi` is on 170 repeaters; `fi-18`, `fi-hel` and
`fi-tmp` on 3 or 4 each; the busiest channels that are not for tools are `#test`, `#bot` and `#finland`,
so the country's is `finland`; and names follow no one form. `ee` comes with Estonia, as a neighbour's.
The simulated mesh has no Finnish nodes yet, and so Finland no demos of its own (UI-90).

## Open

1. **The Danish place name register**: what kinds of place it holds, and so whether it can
   take OpenStreetMap's place (CTRY-80).
2. **OpenStreetMap's coasts and borders** have not been held against an official source.
