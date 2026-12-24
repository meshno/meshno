# 10 Map

What people need from the map, and what it does for them. Evidence: **O** a decision of
the project.

## Who needs what

| who | needs |
|---|---|
| anyone, first | to see that the site is for where they are, or where it ends |
| setting up a repeater | to point at where it stands, and to see they pointed right |
| the same | to see what each region is, and why the place carries it |
| the same | to see what a changed limit takes in, and what comes from across a border |
| adding channels | to see how far a channel is meant to reach |
| updating a repeater | to find it, see the path to it, and that something is happening |
| someone without a mouse, or without the map | all of it, in text |
| someone on a phone, on mobile data | all of it, soon and small |

Not needed: aerial photographs, another map for another country. Nothing here asks for a
second source; the land cover and relief are there so that the map shows land as land, and mountains as mountains.

## Background

| ID | requirement | evidence |
|---|---|---|
| MAP-01 | There is one background, from one host of vector tiles, in one style, drawn by MapLibre. It is the same in every country, task and zoom. | O |
| MAP-02 | The style has a light and a dark form from the same tiles, which differ in colours only, and follows the site's theme at once, without moving the view. | O |
| MAP-03 | Its tiles are the map's; under them, the host's land cover, which colours forest, fields, ice and rock further out than the map's own tiles do; and relief, shaded by MapLibre from the host's copy of Mapterhorn's heights, from zoom 3, with heights up to zoom 8 stretched beyond. There is no other tile source, raster image, 3D terrain, tilt, tiles of our own, or mask over part of the world. | O |
| MAP-04 | Nothing in the background depends on which countries are supported. | O |
| MAP-05 | Names in the background are in the reader's language where the tiles have it, else in the local one. | O |
| MAP-06 | The sources' credits, OpenStreetMap's, ESA WorldCover's under CC BY 4.0 for the land cover, and Mapterhorn's for the relief, linked to its list of sources (Kartverket and Klimadatastyrelsen under CC BY 4.0, Lantmäteriet under CC0, and others), are always on the map, readable, with their links, and as short as each source allows: `© OpenStreetMap` linked to its copyright page, which its guidelines accept ("Attribution text"); `ESA WorldCover (CC BY 4.0)`, shorter than ESA's own text and without its year, which the link shows (esa-worldcover.org, "Data access"); `© Mapterhorn` linked to its list of sources, as its page asks for no wording (read 2026-11-27). On any map it is shown whole when the map appears and folds to its button after 5 s or at the first press, drag, pinch or zoom, as OpenStreetMap's attribution guidelines allow (osmfoundation.org, "Interactive maps", read 2026-11-27); it stays folded while a raised sheet leaves only a strip of map. | O, terms of use |
| MAP-07 | The user can come close enough to tell one building's surroundings from another's, and far enough out to see all supported countries. The background is stretched where its own detail ends. | O |
| MAP-09 | Zoomed out, the world is a globe. A press beside it puts no place. | O |
| MAP-08 | Which source and style it is, is said in one place. Changing it changes nothing else. It is VersaTiles' tiles and letters, with our own copy of its style *colorful* and, for dark, *colorful-dark* (once *eclipse*). If VersaTiles ends, the OpenStreetMap Foundation's tiles, which have the same form, take their place by a change there, without the land cover and relief, and the letters come from the site. It is not changed by itself, as another host would see the visitor. | O |

## What is drawn over it

| ID | requirement | evidence |
|---|---|---|
| MAP-10 | Over the background are only: our zones, the place, the companion, the path to a repeater, what MAP-90 to MAP-97 add to it, and, while one is being picked, the companion's repeaters (MAP-56); on `Why regions`, the simulated mesh (MAP-99); on `Countries`, a country's regions (MAP-102). | O |
| MAP-11 | A zone's shape on the map is the shape that decides (CTRY-70). What is seen is what counts, also where its coast is angular when seen close. | O |
| MAP-12 | What is drawn over the background keeps its meaning without colour: by line, pattern, label or sign as well. It is readable in both forms of the style. | O |
| MAP-13 | Zones are seen through: names and roads stay readable under them. | O |

## The place

| ID | requirement | evidence |
|---|---|---|
| MAP-20 | The user can put the place on the map by a tap or click, and move it by dragging. By keyboard it is put by its coordinate (ZONE-87). | O |
| MAP-21 | A tap puts a place only while one is being asked for, or after the user asked to change it. A drag of the map, a zoom, or a tap on a zone never does. | O |
| MAP-22 | The place is shown with its description (CTRY-40) and coordinate, and the zones it falls in, at once. | O |
| MAP-23 | When the place comes from search or the device, the map flies there, as v2's (MapLibre's `flyTo`, speed 3, about 1.5 s), close enough to see its surroundings; a view brought to what is shown eases there in 0.7 s, by MapLibre's own curve. When it is put by hand, the map does not move. | O |
| MAP-24 | A place that is refused (ZONE-05) is not put. The map shows the supported countries, and where the nearest begins. | O |
| MAP-25 | How exact the pin must be is said beside the map (CTRY-41). | O |

## Regions

| ID | requirement | evidence |
|---|---|---|
| MAP-30 | Every region of the place that has ground is a shape on the map: an area; a group, as its areas together; a point zone with a radius, as that circle and the areas in it; an airport, as its point. The country has its outline, and an `always` region those of every country of the site that has it; what is not there for the place is loaded when such a region is lit. Where areas are one shape, the borders between them are not drawn. While nothing is lit, none is drawn; a region is drawn only while it is lit, and on the regions screen only; elsewhere the map shows the place alone. | O |
| MAP-31 | Choosing a region in the list lights it on both and brings it into view; an airport, a point, together with the place. Choosing it again lets go. What is not lit steps back. A press in the map chooses nothing: only the list does. | O |
| MAP-32 | Pointing at a region changes nothing on the map. In the list its row is outlined, to show that it can be pressed. | O |
| MAP-33 | Own, neighbouring and across a border are told apart. | O |
| MAP-34 | What a shape is, its name, level, and why the place carries it (ZONE-33), is said in its row of the list, not on the map. | O |
| MAP-36 | While a limit is being changed, its reach is drawn around the place, and the zones that come and go are shown as they do. | O |
| MAP-37 | The Regions tab of a running repeater draws as the new repeater's Regions step does (MAP-30): nothing until a region is lit, and the view stays where it is. The earlier drawing of what is added, left and removed was dropped on 2026-12-22. | O |
| MAP-30a | On every regions screen, lighting a region frames it as now. Unlighting the last one, or leaving the screen, eases the map back to the view it had before the first was lit, in 0.7 s; not with reduced motion. | O (2026-12-22); e2e |

## Channels

| ID | requirement | evidence |
|---|---|---|
| MAP-39 | On the companion's channels screen the view takes in the regions of the place's level (the kommun, kommune), the home area and those beside it that the place carries, across a border too, in the part left free, no closer than zoom 13. They are not drawn (MAP-30); the country, the county or län above them and Europe do not bound it. Once for the place; the user's moves after that are kept (MAP-62). | O |
| MAP-40 | Choosing a channel shows the ground of its region, all of it in view, in its dialog (CHAN-47); the map behind does not change. | O |
| MAP-41 | A channel without a region shows none, and says so. | O |

## The path to a repeater

Only where a companion is connected (chapter 07). A new repeater is set up over USB alone, and
has none of this.

| ID | requirement | evidence |
|---|---|---|
| MAP-49 | The companion is drawn at its own position, as it gives it on connecting, and marked as the user's. 0, 0 is none, and it is then not drawn. It is not hidden otherwise. | F `companion:1092-1097`; O |
| MAP-50 | The path from the companion to the chosen repeater is drawn through the hops that are known, in order. The straight distance is said for the whole path, and for each hop whose ends are both known. | O |
| MAP-51 | A hop whose position is not known, or which several contacts match, is a gap that says so. Nothing is guessed (MESH-23). | O |
| MAP-52 | Without a known path, none is drawn, and the page says that the message goes out as a flood. | O |
| MAP-53 | A repeater that shares no position is drawn at the place the user gave, marked as that. | O |
| MAP-56 | While a repeater is being picked, those of the companion's repeaters that share a position are points on the map, and can be picked there. Each says its name, and more by MESH-20. | O |
| MAP-57 | The list stays the main way to pick: it has them all, and what is chosen or pointed at in one is marked in the other. A repeater pressed on the map is scrolled into view in the list and shown selected (UI-72). | O |
| MAP-58 | After one is chosen, only it and the hops on the path to it are there. | O |
| MAP-54 | A command going out and its reply coming back are shown moving along the path. They keep up with the radio: none is still under way when the next one starts. | O |
| MAP-55 | The positions are those the companion has. Drawing the path sends nothing. | O |

## The mesh around the path

What the companion and the repeater tell anyway is shown; what costs the air is not asked for
(MESH-150 to MESH-155). Lines are straight, between positions from adverts: they are not where
the radio goes, and are drawn so as not to look like it.

| ID | requirement | evidence |
|---|---|---|
| MAP-90 | Whether each sending went direct or as a flood is shown on the map, and in the history. When a direct sending goes unanswered and a flood finds another path, the old path fades, the flood goes out, and the new path is drawn. | O |
| MAP-91 | Along a path, a command and its answer move at the pace of the radio (MAP-54). A sending that is not answered stops and fades where it is, without saying where it was lost. | O |
| MAP-92 | A flood is a ring that spreads from the companion, sized by time, not by a reach it claims. | O |
| MAP-93 | A repeater heard passing on our own flood lights up for a moment, if its position is known and one contact alone matches it (MAP-51). | O |
| MAP-94 | Dropped on 2026-12-22 with the trace (MESH-152). | O |
| MAP-95 | Dropped on 2026-12-22 with `Who it hears` (MESH-153). | O |
| MAP-96 | Colour is never alone: what the map marks as weak or removed is also written or dashed (MAP-12). | O |
| MAP-98 | The view follows what is drawn: when the companion, the path, a new path, the hops come, the map moves to show them all, with the repeater, in the part left free (MAP-64), no closer than MAP-23's. What moves along the path, the flood and a repeater lighting up never move it, and MAP-62 holds. | O |
| MAP-97 | Dropped on 2026-12-22: the path is drawn on the map only; no strip of text beside it (`Sent along the path…`, `Messages go direct along this path`, the length in all). | O |
| MAP-99 | On `Why regions` alone, after its story (UI-90), the map shows a simulated mesh over all the site's countries (`src/sim/`, `countries/nodes.json`): invented nodes on real land, a repeater named as the site names one there (CTRY-50), larger on hills, and faint links. It runs by itself at the radio's own pace: every 10 to 18 s, the first five sooner, a companion sends to a channel, or, one time in five, begins a conversation with one of the nearest eight companions of its country that are 10 km away or more and that it can reach. Its four texts go by turns, as the firmware has it: the first by flood; the path back with the ack, by flood; the path the other way, direct; then texts and acks direct along the path, each ack twice as companions like to have it (`multi_acks` 1), repeated only by the next repeater on it, whatever the regions and hop limits. A text not acked in twice the time the firmware reckons, as an ack by flood takes longer than that, is sent again, three times at most, along the path it knows but for the last time, when the path is forgotten and it goes by flood (F `docs/faq.md` 5.3): that is the app's part, simplified. It runs in one of two setups, chosen in the log: `Before regions`, at first, where no repeater has regions, messages have none and only the firmware's 64 hops stop them; and `With regions`, where each repeater has the regions and hop limits the site gives it there, and a companion sends to one of the regions it is inside, drawn evenly, and to another companion in the smallest region both are inside. All else is the same in both: each country's settings, the delays for each repeater's neighbours, who sends and when. Each message has a colour of its own, of ten, that no other under way has, and a conversation has one for all of it. A node that sends lights up with its links, and a packet goes along each to those that can hear it, a direct one to the next on its path alone, in the time it is on the air; one lost to a collision, or on a node that sends itself, stops and fades as a ring. A node has the colour of its last message, until 3 s after nobody repeats that. The mesh is brought into view when the page opens, and the view there was before comes back when it closes. With reduced motion only the nodes and links are drawn. | O (2026-12-23) |
| MAP-100 | A log of the messages the companions send floats over the map, the newest first, the last 30: a compact table, one line each, of its colour, the place its sender is near and whom it is for, whether it is to a channel or a DM, its route (its region, `flood` or `direct`), how many repeaters repeated it, the most of them in a row, as they come; a conversation is one row, with the repeats of all its packets and the longest path. It does not sum up or compare the setups. Pressing one draws the path it took: its sender and the repeaters that repeated it, each with a line from the one whose copy it went by, and whom it is for, a ring where it has not come, both named, but not those that only heard it, over its region in the same colour, faint, which is brought into view as MAP-30a does, but never further out than the whole mesh was, and the rest steps back; pressing it again lets go. A pane under the table then says of it in full, as it goes on. Of one to a channel: its region's name, the counts, and its longest path, each repeater with the hash it puts there. Of one between two companions: all of the conversation, as one end on each side, how far apart they are, and an arrow between them for each step: a text, an ack with the path, the path back, an ack, a try again, with its route; whole when it arrived, dashed while under way, cut short with a cross when it did not. Pressing a step chooses it, and says what the companion does and why, the counts and its path. One between two companions without a region has both its ends and its path brought into view instead; one to a channel without a region moves no view. Not on a screen under 1000 px, where the sheet or card leaves no room. | O (2026-12-23) |
| MAP-101 | How busy the simulated air is, from cold (blue) to warm (red), on one scale whatever the setup, warmest from 70 % on: the part of about the last minute in which a repeater hears someone send, or sends itself. A bar in the log says it, in percent too, as the repeaters' average; pressing it colours the repeaters by it on the map, each with a glow, while the messages step back. Pressing a repeater on the map, or in a message's path, opens a pane: where it stands, how many repeaters it hears, how busy its air is, and apart from that how much it sends itself and what is left of what the duty cycle lets it send, as a tank and not as heat. It stays when the setup is changed. | O (2026-12-23) |
| MAP-102 | On `Regions` of `Countries` (UI-93) the map shows every region of the chosen level of a country at once: areas filled in eight soft colours, no two neighbours alike, each with its name and its region's name where it is widest, as many as there is room for, the largest first. Where they overlap the smaller lies over the larger. Airports are points, those that are the nearest somewhere in the country, those abroad among them, with lines on its land where the nearest changes. The country is brought into view, and the view there was before comes back at the end. | O; `src/map/mosaic.test.ts` |
| MAP-103 | A region is chosen in the list; a press on the map puts the pin (MAP-104). It stands out and the others step back, with a rim, dashed, of where a repeater outside it carries it too, worked out by the level's own rules (`near` and `beside`, with the limit across a border), all of it brought into view. One that only repeaters across a border carry from outside has no rim, as most of it would be sea: the card says it. | O; `src/map/mosaic.test.ts` holds the rim to what ZONE-33 gives |
| MAP-104 | A press on that map puts a pin (UI-93), and the map shows instead the regions a repeater at it gets: those it is inside each in a colour, over each other, and those it has from outside in the colour of neighbours. One chosen in the list stands out with its rim (MAP-103), and the pin in view with it. A country, or what all have, is drawn only when it is the one chosen, as it lies over the sea as well, and is seen as in the country's first view. The pin is dragged, or a press moves it; the view stays, but for the first time, when the home area is framed, and for a place out of view. | O |

## Moving and stillness

| ID | requirement | evidence |
|---|---|---|
| MAP-60 | Motion explains something. When nothing is happening the map draws no new frames. | O |
| MAP-61 | With reduced motion asked for, the view jumps and nothing moves along the path; the same is said in text. | O |
| MAP-62 | The map never moves while the user is moving it, and an automatic move ends when they touch it. | O |
| MAP-63 | The first view is that of the reader's country, by their language, else of all supported countries' first views together; their whole boxes would reach Svalbard. It is fitted to the map left free by the card, also when the map gets its size late, until the user or the page moves it, and is never further out than zoom 3, with its middle in the middle of what is free: a small strip of map above a phone's sheet showed Europe and Africa. | O |
| MAP-64 | What lies over the map, a panel or a phone's sheet, is counted: what is brought into view is in the part that is free. A change of what lies over it alone, the sheet moved by a finger or by a new screen, a wider card for `Why regions` or `About`, never moves the map; only something newly brought into view does, as the simulated mesh is (MAP-99). The card stays still while a region is lit; the map's own moves in MAP-30a are deliberate view changes. | O |

## When it does not work

| ID | requirement | evidence |
|---|---|---|
| MAP-70 | The page is usable before the map is there, and does not jump when it comes. | O |
| MAP-71 | If the background does not come, zones, the place and the path are drawn on a plain ground, and the page says so. It is tried again without the user doing anything. | O |
| MAP-72 | If the browser cannot draw the map at all, everything works without it. | O |

## Without the map

| ID | requirement | evidence |
|---|---|---|
| MAP-75 | Everything the map shows is also in text, and everything it does can be done by keyboard; but for the path itself, whose strip of text was dropped on 2026-12-22 (MAP-97). | O |
| MAP-76 | The map can be skipped by keyboard, and has a name for a screen reader. What changes on it is announced once, in words. | O |
| MAP-77 | On a phone, one finger on the map moves the map where the page is not behind it, and the page can always be scrolled past it. | O |

## Weight and privacy

| ID | requirement | evidence |
|---|---|---|
| MAP-80 | The map code, its worker and its style sheet are at most 460 kB compressed, and is not loaded before the page's first paint. | O |
| MAP-81 | On a phone, from a cold start, the first view is drawn with at most 500 kB of tiles, land cover, style, letters and signs, compressed. Relief starts at zoom 3, further out than a phone's first view, so it is not in it; a place brings about 300 kB of it. A wide screen's first view, at about zoom 3.5, brings about 1.4 MB. | O |
| MAP-82 | The map asks one host for the background, and no other. It sends it nothing but the request for tiles, style, letters and signs. | O |
| MAP-83 | The site says that this host sees the visitor's address and the area that is viewed, and names it, on `About`; not on the start. | O |
| MAP-84 | No key, account or cookie of the visitor is needed. | O |
