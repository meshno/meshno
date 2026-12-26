# 11 Interface

What is on each screen, and what each state says. The interface is as the earlier site's, but for
what *Changed* lists. What a thing means, and when it is allowed, is in the chapter named; this one
adds only where it is and how it reads. Evidence as in chapter 04; **V** the earlier site, run and
read on 2026-11-25.

Texts are titles and buttons as they read in English. Help texts are written while building, plain and
short, and say what the chapters require.

## Changed from the earlier site

| what | why |
|---|---|
| One map style, with relief; no 3D or switch to a detailed map | MAP-01, MAP-03 |
| The place, and a line on what the address holds, on the place screen | LINK-11, LINK-12 |
| No block for 1.15 over USB | USB-17 |
| Power is asked about after connecting, with the regions to remove, on one screen | USB-51, CMD-07 |
| Regions no longer fitting each have a tick; nothing is removed unasked | REG-14 |
| No country's words, levels or radio name are fixed: they come from its file | ZONE-14 |
| The path to a repeater is on the map and in text (MAP-50 to MAP-55) | chapter 10 |
| Languages are listed only when there is a translation | O |
| The start's picture is our own map at Lillehammer, its kommune lit, made by `tools/start-picture.ts` and credited; the earlier one was relief this map does not have | O; MAP-03, MAP-06 |
| `europe` and `eu` are one row, and rows are indented by what they hang under | O |
| Regions have an eye in place of ticks that cannot be changed | UI-46 |
| `Edit` of messages without a region and of the default region opens there | UI-44 |
| A setting says where its value comes from only where a country gives it | SET-06 |
| The pin is a target, whose middle is the place | O |

## Frame

| ID | requirement | evidence |
|---|---|---|
| UI-01 | The map fills the window. Everything else is one card over it: on a wide screen at the left, 20 px from the edges, as high as its content needs and at most the window; on 720 px or less a sheet from the bottom, the full width, rounded at the top. | V |
| UI-02 | The card is 500 px wide; 600 for a new repeater's send step; 640 for a running repeater's review and update after it (UI-76 to UI-83), and for the two pages. | V |
| UI-03 | The sheet takes 56 % of the height, for a task's first screens (the start, the search, the companion's connect) as much as its content needs and at most 80 %, so that the map shows above it, and 22 % while a place is being picked on the map. A swipe up on its content, however short, raises it to 95 %, and goes on to scroll the content once it is there. `About` is always raised and scrolls at once; the film of `Why regions` does not move. A page leaves the sheet under it as it was. It opens raised, except where the map is the point: the first screens, place, regions, picking a repeater. It has no grip line: its head is where a finger moves it. The task switch's names stay on one line from 360 px; narrower they wrap, never cut off (UI-98). | V |
| UI-04 | The card's head stays: logo and name (start over), `Why regions`, `Countries`, `About`, languages (UI-24), theme. On a narrow card the name is left out. Under it, where there are steps, a row of step badges and one line on what is settled. | V |
| UI-05 | Steps are badges: done ones have a check and go back when pressed, the current one is filled, later ones wait. | V |
| UI-06 | The foot of a card with steps stays: a quiet button back and one filled button on. There is one filled button on a screen. What keeps it disabled is said above it. | V |
| UI-07 | The theme goes round system, light, dark, and says which. It is kept in the browser. | V |
| UI-08 | Over the map are only zoom and north, the credit, and while a place is picked a bar with what to do and `Cancel`. Escape cancels too. | V; MAP-10 |
| UI-09 | Dialogs are over a dark veil, close by a button, Escape or a press outside, and give the focus back. | V |

## Look

| ID | requirement | evidence |
|---|---|---|
| UI-10 | Letters are IBM Plex Sans; names, regions, commands and numbers to copy are IBM Plex Mono. Both are served by the site. As the earlier site: running text is 14 px, 1.55 high, in the muted colour, with what it stresses in bold ink; a heading of a part is 16 px semibold (600, as v2 draws its 700 with no heavier face); text is drawn with the platform's thin smoothing (`-webkit-font-smoothing: antialiased`), as v2's; the start's line under the name is 19 px, weight 500, in ink, the area's name (chapter 03) in the accent at 600; a page's title is 28 px, and its parts are under a hairline. | V |
| UI-11 | The card is frosted glass over the map, nearly three quarters opaque, with a thin white line inside its edge, brighter along its top, as the earlier site's. Without blur, or where less transparency is asked for, it is solid. | V |
| UI-12 | Light: ink `#15211b`, paper `#fbfcf9`, muted `#4f5d55`, accent `#0a6c62`, neighbours `#4a5cb0`, warnings `#9a3412`. Dark: `#e8edf2`, `#10151b`, `#a3afbd`, `#5eead4`, `#a9b6ff`, `#f97316`. There is one accent in each. A filled button in light is the accent darkened, `#085a52`, with 18 px at its sides; a current step badge is 30 px high. | V |
| UI-13 | Corners: card 18 px (sheet 22), buttons 12, fields 10. Buttons are at least 48 px high, fields and choices 40 to 44; the card's head is as the earlier site's: a 64 px bar (56 on a phone), its links 44 px high and the theme button 36 px square, at the right. A row of choices is v2's: a sunk track, 10 px, 3 px inside, segments sharing its width, 40 px, 13 px, the chosen one raised and semibold; the name's preview box and meter are v2's, in both themes. | V |
| UI-14 | Text has a contrast of at least 4.5 to 1 on the card over any map, and meaning never rests on colour alone. | O; MAP-12 |
| UI-15 | Motion is short and explains something, on one curve, `cubic-bezier(0.2, 0.8, 0.2, 1)`: the card moves to its next height in 380 ms, on a phone too, and stays as it is while a log fills (MESH-69, UI-80); a progress bar eases to each step in 380 ms on the same curve and creeps slowly towards the next while a command waits, never past it, and does not move where motion is reduced; each phase (reading, tuning, sending) has its own bar, which starts at 0 (its creep begins only once it is drawn) without running back from the last, and its new content fades in at once, in 260 ms, while a task's start folds as v2's (UI-20): the introduction folds away by its rows in 550 ms and the three choices become the switch, in 550 ms, before the task's screen fades in; the task switch, the step badges and an opened `Edit` fade in in 260 ms; its width and the sheet move in 0.3 s, and a wait shows only after 0.4 s. With reduced motion asked for there is none. | V; MAP-61 |
| UI-16 | Commands are in a dark block in both themes, marked as English. Codes to scan are dark on light in both. | V; CHAN-45 |

## Getting around

| ID | requirement | evidence |
|---|---|---|
| UI-20 | Start shows what the site is: `The aim of the configurator is to make the network faster and more reliable by standardising node names and by scoping traffic to regions drawn from each country's own geography: kommuner, fylker, län, landsdeler and maakunnat. MeshNO works over USB, Bluetooth and LoRa remote admin.`, the levels from `area` (chapter 03); and asks `What do you want to configure?`: `New repeater` (over USB), `Existing repeater` (via companion), `Companion` (set up channels). Choosing one folds the introduction away and turns the three into a switch at the top, on the search and a companion's channels; a repeater's steps have their own row instead. `New repeater` there starts afresh at the search, with nothing of a companion's place; `Companion` takes the place to its channels. | V |
| UI-21 | The browser's Back goes a step back, and from a task's first screen to the start. Each step is one entry. Going back to an entry writes the present plan into its address. | V; LINK-11 |
| UI-22 | Back, a link, the switch, the logo, closing and reloading all ask first where USB-38, MESH-14, MESH-114 or LINK-16 say so. The browser's own question is used for closing and reloading. | O |
| UI-23 | `Why regions`, `About` and `Countries` are cards over the map at `?p=why`, `?p=about` and `?p=countries`, keep the plan, and close with `Back to the configurator`. `?p=contact`, the earlier site's, opens `About`. `/join/` and `/visit/`, short addresses to give to visitors, open the companion's task (LINK-36). | V |
| UI-24 | The language is `?lang=`, else the browser's, if there is a translation, else English. Only languages with a translation can be chosen, and with English alone there is no choice. | O |
| UI-25 | `#link=1` without a step opens the first screen of its task where there is no place, the place step for a repeater and the channels for a companion where there is. | O |
| UI-26 | A refused, newer or converted link (chapter 05) is said in a box at the top of the first screen, until it is closed. | O |
| UI-27 | A new screen starts at its top, with the focus on its heading, and is said once to a screen reader. | V; MAP-76 |
| UI-28 | The introduction is drawn before the map, the country data and the radio code are loaded. If one of those fails, the page says so and offers to try again. | V; MAP-70 |

## A place

Used by a new repeater, a companion, and an update without a position.

| ID | requirement | evidence |
|---|---|---|
| UI-30 | A search field, then, after `or`, two equal buttons: `Use my location` and `Pick on the map`. Under the field the country's examples (CTRY-58) and the supported countries (CTRY-30). | V |
| UI-31 | Results show while typing, in one panel with the field: at most six rows, each with an icon for its kind, the name, and under it where it is and, for a place with postcodes, how many (ZONE-85). Touch rows are 56 px. Arrows and Enter choose. Loading, no match and more than fit are said in the list. | V; ZONE-85 |
| UI-32 | No position from the device is said under the buttons, with the search as the way out. | V |
| UI-33 | A refused place is said there and on the map (MAP-24), and the supported countries are named. | V; ZONE-05 |

## New repeater

`Place` · `Name` · `Regions` · `Send`

| ID | requirement | evidence |
|---|---|---|
| UI-40 | First: `Where will your repeater stand?`, what a repeater is, what is needed, and where the browser has no serial ports, that the plan can be made here but not sent. Then UI-30, and a fold, open on the first visit, `Board just arrived? Get Repeater firmware on it first`: the antenna for the country's band before power; check and flash the firmware, `Repeater`, not companion or room server, for the board's exact model (a Heltec V3 is not a V4), an nRF52 board in DFU mode; not sure what it runs: the send step reads it; erase first if it was another; close the flasher; a data cable, and the CP210x or CH340 driver where the computer asks for one; the first start after flashing takes longer, while an ESP32 board prepares its storage (F `simple_repeater/main.cpp:76`); set up on the desk, then mount. That it was shown is remembered in this browser, and nothing else with it. | V |
| UI-41 | **Place**: `Is this where it will stand?`, the description as heading, the levels in `show` and the coordinate in a grid, `Change the location`, the country's hint, and LINK-12. On: `Yes, it stands here`. Back: `Search again`. | V; CTRY-40, CTRY-41 |
| UI-42 | **Name**: the part from the template stands fixed before the field; under it the whole name and a meter of bytes. A hint says where the suggestion came from. Then `Share its position with others · recommended`, the word muted and without a star: `No`, `From the pin`, `From its GPS`, each with what it does, the coordinate that would be shared, and `Change the location`. Then `Owner info recommended`, the word muted and without a star, with an example in the empty field, `e.g. callsign / 6 dBi omni, 22 dBm / solar`, and under it, its first words bold, `Contact / antenna and transmit power / power supply.`, that others who hear the repeater can then reach the owner if it causes trouble, and that anyone can read it without logging in, so a contact fine in public such as a callsign or a name on Discord, not a phone number or address. On: `Continue to regions`, disabled while the name or the owner info has a problem, which is said. | V; SET-50 to SET-56, CTRY-55 |
| UI-43 | Without a place part it does not go on: `Type a place to continue`, and that it is the hill, street or part of town people nearby know. | V; CTRY-55 |
| UI-44 | **Regions**: `Resulting regions it serves`, then that a message can carry a region, so that it travels only where it is meant for, that this repeater passes on those of the regions below, and that pressing one only shows it. The rows are read and not chosen, 14 px, 37 px high: each with name, level (not repeated where the name ends with it), distance, and the region name at the right; neighbours in their own colour and with the word. Two rows at the end have a tick of their own: messages without a region, and the default region, with `Edit`, which opens its choices under the row, as far in from the sides as the rows' text, with the row's own space above and below. `Limits` is beside the heading. | V; ZONE-33 |
| UI-45 | Under it `Custom`, with what goes there (a name outside the country's scheme, such as a group's own region), the names added by hand, `Delete`, and a field with `Add`. A refused name says why; one of ours points to `Limits`. | V; REG-17 |
| UI-46 | A chosen row and its shape on the map light together (MAP-31), in one colour. A line above the list says that pressing a row only shows it on the map, and each row has an eye for that, filled while it is shown. More than 32 regions is said above the foot (ZONE-71). On: `Continue to send`. | V |
| UI-47 | **Limits** is a dialog: one number in km for each limit the user can change, named by its country, a warning where ZONE-52 says, `Back to the defaults` if any is changed, `Done`. The list and the map follow as numbers change. | V |

| ID | requirement | evidence |
|---|---|---|
| UI-50 | **Send**: `Send to the node`, with the firmware beside it once read. `Admin password`, with `Don't set a password` under it (USB-02). A fold `Advanced settings`. The block, with the number of commands and `Copy all` (USB-40, USB-46). What will be shared (USB-05). To press reset first on one that was set up before, and connect at once. On: `Connect by USB and send`. | V |
| UI-51 | **Advanced settings**, in this order: coding rate, power, receiver; timing, which says TIME-05; routing; double acknowledgements; default region; messages without a region and their hop limit; duty cycle; adverts; hop limits; power saving; guest password. The recommended value has a star, and where it comes from is said (SET-06). Few values are a row of choices; ranges are sliders with the value and its unit; hop limits are said in words, `at most 3 hops`, `no limit`; the path hash by its size and reach, `2-byte · 32 hops` (FW: mode n puts n+1 bytes a hop; at most 63 hops (6 bits) and 64 bytes); the hop limit of messages without a region links to `Why regions`; a value not offered is shown as chosen. | V; SET-10 to SET-27 |
| UI-52 | Power says that it is the radio chip's and that the board is asked about after connecting. | CMD-07 |
| UI-53 | The states of a run replace the fold and the block, in the same place: | V |

| state | shown | buttons |
|---|---|---|
| choosing a port | `Connecting…` | – |
| waiting (USB-15) | `Waiting for the node to start…`, the seconds, and what can take long | `Cancel` |
| reading, keeping awake | `Reading the node…`, the lines as they are answered | `Stop` |
| questions (USB-51) | one list: power, with the slider, the estimated output and the country's limit in dBm and mW; the regions to remove, each with its tick, and those staying | `Send with these`, `Stop` |
| sending | lines answered of all, a bar, each line with its state and reply | `Stop` |
| stopped (USB-33 to USB-35, USB-50) | which line, what that means (USB-34) | `Send again`, `Copy the log`, the chat |
| refused before sending (USB-16, USB-17, USB-20) | why, and what to do | `Try again` |

| ID | requirement | evidence |
|---|---|---|
| UI-54 | `Stop` in a run does not ask. What it leaves is said (USB-25, USB-34). | O |
| UI-55 | **Done**: `… is set up`, lines noted or unexpected, then, numbered, `Check it on the desk` (its advert comes within a minute; if not, power it off and on), `Install it at its final location`, `Tune its timing` (where: `Existing repeater`, log in, `Timing`, `Automatic`; tuning also sets its clock, TIME-42), and `Good to know` (USB-43 to USB-45). Then `Set up your companion for this area` and `Set up another repeater`, each with a line under it, and no `Back`. | V |
| UI-56 | `Set up another repeater` starts from no place, with limits, name, password and changed settings gone. | V; ZONE-54 |

## Companion

| ID | requirement | evidence |
|---|---|---|
| UI-60 | First: `Using MeshCore here?`, the radio settings by the country's name once it is known (CHAN-49), and UI-30. | V |
| UI-61 | Then `Channels for …` (CTRY-60), how to add one, and that anyone who knows the name can read it. `View this first` opens CHAN-48 in a dialog (UI-64), with `Use without regions` and `Got it`. `Region scope`: `Skip`, `Include` (CHAN-43). | V |
| UI-62 | Each channel: a small code, its name, what it is, its region, `Map`, `Open in app`, the buttons beside the channel on one row at every width, smaller on a phone (an accepted exception to UI-13). The order is CHAN-05. `Search again` and `Pick on the map` are last. | V |
| UI-63 | The code or `Map` opens a dialog in the middle of the screen: the area with what it means, the code, name, scope choice, secret, `Open in app`, and a close × at its top right. On a phone it is a sheet from the bottom, `Open in app` held at its foot. | V; CHAN-45, CHAN-47 |
| UI-64 | The dialog: a band with `Before setting up companion regions` and that it takes a minute; the five steps on the left, each a title and a line; on the right a phone with every screen of the MeshCore app the step goes through, each ⋮ pressed, in the app's dark look and its words, and a line under it. Its home screen lists `Public` alone, and the channel once step 3 has added it. The companion's own name, key and position are never drawn; the radio, path hash size and power are the country's. A step plays again and again, as long as its screens need each time, the phone coming in from nothing and going out to nothing, with a bar and a pause, until the user moves on: `Next step`, or pressing a step, plays that one from its start. Under step 5, `Still stuck? Ask the community in …`, with the country's community links where people answer (CTRY-08): its chat, forum, guide and wiki, not its map. Under it, where step 1 finds no default region, to use the channels without regions. On a phone the drawing is above the steps. With reduced motion asked for, nothing plays: each step shows its last screen. | V; UI-15 |

The app's screens in each step, as screenshots of the iOS app show them; regions and channels are the place's:
Settings open from the channel list's gear, and scroll down to `Network Settings`; menus open from their ⋮.
1. `Settings`: `Selected Preset`, `Frequency (MHz)`, `Bandwidth`, `Spreading Factor` and `Coding Rate` lit in turn, with the country's, then ✓.
2. ⋮ › `Tools` › `Discover Regions` › `Discover Regions`, then on that same page `Discovering Regions`, and the regions found come in one by one, `n regions discovered`, and `Add` is pressed on the default region: a ✓ in its row and `Region has been added!`.
3. `Settings`, under `Network Settings`, `Default Region Scope` › `Select Region` › the default region, which then shows under `Default Region Scope`.
4. ⋮ › `Add Channel` › `Scan QR Code` › the channel's code › `Create Channel`, its `Channel Name`, `Secret Key (hex)` and `Region Scope` filled by the code › `Add Channel` › the channel, `Region: …`, and `Channel has been added!`.
5. `Default Region Scope` cleared with its ×; still not, the channel › ⋮ › `Set Region Scope` › `Select Region` › ⋮ › `Clear Scope`.

## Existing repeater

`Connect` · `Pick` · `Review` · `Send`

| ID | requirement | evidence |
|---|---|---|
| UI-70 | First: `Change a repeater without climbing up to it`, that a new board goes by USB, what is needed (companion in reach and free, admin password, browser, 1.15 or newer, with a `Tested versions` link to `About`), `Connect by Bluetooth`, `Connect by USB`. What the browser lacks is disabled and said. While it connects: `Connecting to your companion…`, and over Bluetooth that the browser may ask for the PIN the phone used. | V; MESH-10 |
| UI-71 | Connected, the line under the badges says the companion's name, connected or not, its battery, and the chosen repeater. It starts where the badges and the card's text start (the card's padding), on a phone as on a desk. A fold above the content holds messages that arrived (MESH-15). | V; MESH-16; e2e measures x |
| UI-72 | **Pick**: `Which repeater?`, a filter, how many are heard, and the list: name (16 px, a row 60 px high), when heard, whether it shares its position, the path. Pressing one, in the list or on the map (MAP-57), opens it in place; one chosen on the map comes into view in the list, centred if it can be, smoothly unless motion is reduced (UI-15), shown selected (`aria-current`) with the sheet raised, and focus is not moved. Opened, it has: `Admin password`, `Remember it …`, `Forget the path`, what a flood does if it will, `Log in and read its settings`. An empty list says how repeaters become known. `Disconnect` is last. | V; MESH-20, MESH-31, MESH-34, MESH-35 |
| UI-73 | No answer, and guest access, are screens of their own, with MESH-37 and MESH-32, `Back to the list`, `Try another password` and, for no answer, `Try again`. The heading of no answer names the repeater. | V |
| UI-74 | **Reading**: a bar and the console. A question (MESH-66) shows over it, with `Ask again` and `Leave it unknown`, which counts down. | V; MESH-69 |
| UI-75 | After reading there are three views: `Guided`, `Regions`, `Console`. They are tabs of 14 px, and arrows move between them. | V |
| UI-76 | **Guided**: name (24 px, mono, weight 500); place and where it came from (its advert, or where the user put it), firmware, path, time since start, `Update repeater location`. There is no path card in the review, and no path strip anywhere (pick, reading, sending): no `Who it hears`, `Test the path` or `How it fares`, and nothing of them on the map (dropped on 2026-12-22, and the path strip everywhere, MAP-97). Without a place, `Where does it stand?` and UI-30 instead of rows. | V; MESH-75 |
| UI-77 | Then `n changes · m ticked to send`, the rows (38 px high, name 13.5 px weight 500; a phone's two lines about 51 px), and folds: `Already right`, `Commands to send`. A row is a tick, its name, what it has → what it becomes, and `Edit` or, if it was not read, `Read`, in weight 500 and not underlined. It opens in place with the same control as UI-51, and where the user's differs, what MeshNO recommends with `Use it`. A row that restarts, is blocked or waits for another says so. Default region is said with its name and code (`none → Norway (no)`, the name from the country file); regions as `none → 9 regions for this spot`. Owner info is `not read` with `Read` until asked; read and unset it is an open row, `not set`, with `Not set: others who hear it have no way to reach you. Edit to add …`; its edit has the new repeater's example, lead and privacy advice (UI-42). Timing says that it counts the neighbours and sends the delays for that many with the rest, with no pause (TIME-60), and how long asking takes (TIME-20). The position is a row like transmit power: `not read` with `Read`, and a change once the place was moved by `Update repeater location` (MESH-87). | V; MESH-92 to MESH-98 |
| UI-78 | The foot says what will happen: `Send 3 changes`, `Tune and send 3 changes`, `… and restart`, or why not. The filled button keeps its colour (`#085a52`) and its words on one line, on a phone too. | V; TIME-15 |
| UI-79 | **Regions**: the same screen as the new repeater's Regions step (`Regions.svelte`, UI-44, UI-45: its intro, 14 px rows, the eye, the level not said twice, `Custom`'s line, `Edit` opened inside its row, nothing drawn on the map until lit), here for what it becomes; where the repeater holds none of the spot's regions it says `All 9 regions for this spot are missing.`; what would be removed is listed with ticks (REG-14), then what stays. `Review and send in Guided` is last. A level already in a region's name is not said again (`Bergen Airport, Flesland`). | V; MESH-101 |
| UI-80 | **Console**: the history, newest last, each with command, reply, signal and round trip, and no clock time, and under a known reply what it means (`↳ 869.618 MHz · 62.5 kHz · SF8 · coding rate 8`, `↳ no regions yet; untagged floods allowed`); a prompt with bytes of 160; quick reads; a question before what MESH-143 names. The command waiting for its answer is the log's last line, `aria-busy`: its command, and where the reply will be three dots appearing one by one in the terminal's muted colour (a still `…` where motion is reduced), with no seconds or time; it becomes its answered line, with signal and round trip, in place. The prompt is part of the log's terminal: directly under the log in the same box, with no gap and one border and corner radius, the same background, mono font and colours (light and dark), a `›` before the caret, and `Send` quiet in that style. Its field is labelled `Command`, 16 px so a phone does not zoom, has a visible focus ring, and its text is 4.5:1 or more on the terminal. The log has its height from the start (MESH-69), also while sending. After Done the console stays, with what was sent in its log, for commands to go on (UI-83). | V; e2e |
| UI-81 | **Sending**: `Tuning its timing`, with `Nothing sent yet`, the round, a bar that starts at 0 and, where only the table is read (TIME-31), moves with the pages read, `Stop asking`; the log of tuning, sending and what follows holds that run's own lines, not the reading's (the Console keeps every one, MESH-141); then, with no pause to confirm (TIME-60), `Sending over the mesh`, a bar, the line `One line at a time: the next goes out only when the last has been answered. Keep this page open and the companion connected.`, the console, `Stop`. `Waiting for it to restart…` follows if the radio changed. | V |
| UI-82 | **Stopped** says which line and what that means (MESH-113), with `Back to the list`, `Read it again and review`, `Continue from here`, as each is allowed. A lost companion is a screen of its own, with `Connect again` (MESH-13). | V |
| UI-83 | **After a run** the running repeater's review is shown again, the Guided tab, and there is no separate done screen. At its top a large check mark in the accent colour, drawn in on the site's curve (still under reduced motion), and `Every line got the answer it should.`; or, if some did not, a calm line (`Not every line got the answer it should`) and the lines noted or unexpected. Under it: why timing was not tuned where it was not (TIME-63), that the regions read again match the plan or how they differ (REG-29), the advert and why (MESH-132) with `Send an advert`, and `Disconnect`; `Update another repeater` is the foot's quiet button. The rows show what the repeater has (MESH-116), so nothing differs and no box is ticked; timing says `tuned just now` where it was tuned, unticked and still editable (kept in this page's memory for this reading, not stored). A row that failed stays, differs, is ticked and says why (refused, no answer, answered unexpectedly, tuning skipped), and the foot's main button is `Try again (n)`, which sends just those. The Regions and Console tabs stay, the console with the run's lines in its log (UI-80). | V; e2e |

## Pages

| ID | requirement | evidence |
|---|---|---|
| UI-90 | **Why regions** opens as a story of eight scenes that plays by itself, as a movie without buttons: the map fills the window, and a caption at its foot has a drawing that moves and a line at a time, each up long enough to be read. A scene goes on when its lines are read and the map has shown its part. A press anywhere or the space bar holds it and lets it go on; thin lines show the scenes and go to one; `Skip` goes to the end. With reduced motion it does not play: it is a card with all of a scene's lines, `Previous` and `Next`. The simulated mesh plays each on the map, with nobody else sending. A companion sends a question, seen close, in a bubble; the first repeaters repeat it; without a region it goes on, the map drawing back as it does, with a count and the countries it comes to; the repeater furthest off that repeated it, with its name and how far it is, the map going there along the path; the same sent to a region, shown, where it stops; how far the sender can choose to send it, through the place's regions to its country; one repeater without regions, named, that stops a message to a region, the one of all whose lack stops the most of it, and then the message going on when it has them; and what it takes, with the two counts, `New repeater`, `Watch again` and `See it live`. It begins at the place and with the region of the reader's country (`examples.story` in its file), by the plan or the language, else the first that has one. Time goes slower near and faster far. While it is told the page alone moves the map: no log, buttons or gestures on it. With reduced motion each step shows how it ends. `See it live` opens the text and the mesh as it runs (MAP-99 to MAP-101): what a flood is, how far each kind of region reaches as bars, the problem, scoping, that it needs cooperation, what it means for a repeater, why messages without a region have a limit, a lookup of a place's regions, the way back to the three tasks. Its examples come from the reader's country. The reach is a sunk panel of thin bars, each with its region's code and name; the one without a region goes on past them, hatched. | O; ZONE-14 |
| UI-91 | **About**: what the site is and who made it, per country CTRY-08, the sources and licences, what is sent where (MAP-83, LINK-10), tested versions, contact, the site's version, licence and source code. | V; README |
| UI-92 | **Countries**, at `?p=countries`, linked from the card's head, `About` and the regions step: what each country's file says, in words, for whoever wants to know or correct it; nothing is changed there. A country is chosen, the reader's first. `Regions`, first: UI-93. `Names` and `Channels`: UI-94. `Compare`, beside the countries: their regions, names and settings side by side, what differs, or all of it with that marked; on a phone each country is a line under what it is about. `Settings`: every setting a repeater there gets, by what it is about, those the country has decided for itself marked, with their source and reason; the band's limits; the delays. `About`: CTRY-08, where to ask, and the data's sources and licences. Something wrong is told by email, with the country and part in its subject. The file itself is linked. The address holds what is shown, so that it can be linked: `?p=countries&country=<id>`, or `country=compare`, and `&tab=<names, channels, settings or about>`; what it does not know is as if left out. A country that comes from the plan's place or a pin is not written, only one chosen, linked, or first shown without a place (LINK-10). Changes add nothing to the history, and another page or the configurator has none of it. A link with both this and a plan opens the country, the plan under it. | O (2026-12-26) |
| UI-93 | `Regions` of `Countries` begins with a place: `Press the map, or search`, with the search of UI-30 as a field alone. The plan's place, where it is in the country, is there from the start. Of a place: what it is called, how many regions a repeater gets there, and each with its level and why, those it is inside first, the smallest first, up to its country and Europe, then the nearest. It follows the pin as it is dragged, and the country chosen follows it over a border; outside all countries it says so. `New repeater here` starts one there, with nothing kept of the plan before. Without a place, under the search, all regions of the country: the levels that give regions to choose from, those of one name told apart by a region of each; what the level is and, from its rules, which repeaters carry one, in words; a search; and all of them in a list by name, each with its region's name. One that is chosen shows its name, its region to copy, who carries it, what it is within and what it contains, each to be pressed. The card is 440 px wide, and a phone's sheet leaves the map room. The map shows the same (MAP-102 to MAP-104). | O (2026-12-23) |
| UI-94 | `Names` of `Countries`: a whole name as the site gives it at the plan's place or the country's example, taken apart by its template, each piece with what it is; more names given in the country; where the suggested place comes from, in the order of CTRY-53; and what fits. `Channels`: every channel the country lists, in its order, with what it is and its region or the rule for it, those of a level as one row that opens to all of them, and `See the channels for a place`, which starts Companion. | O |

## Accessibility

| ID | requirement | evidence |
|---|---|---|
| UI-95 | Everything can be done by keyboard, in the order it is read, with a focus that is seen. Panels come before the map. | V; MAP-75 |
| UI-96 | Progress and results are said politely, and only questions and errors at once. Countdowns are not read out second by second. | O |
| UI-97 | What counts down (a question's `Leave it unknown`) can be ended by a press, and what happens by itself is on its button. | V; MESH-66 |
| UI-98 | At 200 % letters and 320 px width nothing is cut off and nothing needs scrolling sideways, but the blocks of commands. | O |
