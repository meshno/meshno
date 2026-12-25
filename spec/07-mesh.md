# 07 Update over the mesh

The browser talks to the user's companion over Bluetooth or USB. The companion logs in to a
repeater and carries commands to it, one by one. What can be set, and the plan for regions, is
chapter 04. Finding the delays from neighbours is chapter 08. The map is chapter 10, the panels
and the way back are chapter 11.

Evidence as in chapter 04. `repeater` is `examples/simple_repeater/MyMesh.cpp` at
`repeater-v1.18.0`, `companion` is `examples/companion_radio/MyMesh.cpp` and `chat` is
`src/helpers/BaseChatMesh.cpp` at `companion-v1.18.0`. **H** results are a Heltec V3 companion
and a Heltec V4 repeater in direct range, both at 1.18.0 unless another is given.

## The steps

| step | goes over the air | changes the repeater |
|---|---|---|
| 1 connect to the companion | nothing | no |
| 2 pick a repeater | nothing | no |
| 3 log in | a login | no |
| 4 read | one command for each value | no |
| 5 review | nothing, except what the user asks to read | no |
| 6 send | tuning first, if ticked (chapter 08); then the commands of the ticked rows | yes |
| 7 restart, only if the radio changed | `reboot`, logins, `clock sync`, `get radio` | yes |
| 8 done | an advert, if the user asks | no |

## Supported versions

| ID | requirement | evidence |
|---|---|---|
| MESH-01 | A repeater on MeshCore 1.15.0 or newer is updated. An older one is refused after `ver`, naming its version. Nothing has been changed. | H 1.15.0, 1.16.0, 1.17.1, 1.18.0, EasySkyMesh 15.0.1 and 17.1.6, and 1.17.0 read only; 1.14.1 makes regions that deny floods |
| MESH-02 | A version is read as USB-18 and USB-19 say. | O |
| MESH-03 | On 1.15 `flood.max.unscoped` and `flood.max.advert` are neither read nor sent, and their rows say that they came in 1.16. Regions are sent as REG-33. `radio.fem.rxgain` is read and sent from 1.17. | F `CommonCLI.cpp:782@repeater-v1.15.0`: reading either would answer with `flood.max` |
| MESH-04 | `set repeat` is neither read nor sent. | O; one that is off may be so on purpose |
| MESH-05 | A companion older than 1.15.0 is warned against, naming its version. Its version is read on connecting. | F `companion:1056-1075`; O |

## Companion

| ID | requirement | evidence |
|---|---|---|
| MESH-10 | The user chooses Bluetooth or USB, as the browser offers them, and the device in the browser's own dialog. Where the browser offers neither, the page says so. While it connects over Bluetooth the page says that the browser may ask for the PIN the phone used (v2's line, taken 2026-12-22). | O |
| MESH-11 | Connecting that does not finish in 20 s from choosing the device fails, with what to try. No device chosen has its own message. | O |
| MESH-12 | On connecting, the companion's clock is set from the computer's. A refusal means that it is ahead already, and is not an error. | F `companion:1150,1287-1296`, `repeater:114,676,709`: logins and commands carry its time, and older ones are refused |
| MESH-13 | When the connection to the companion is lost, whatever was running stops, the page says so and what had been answered, and offers to connect again. Closing it from the page is not reported as a loss. | H: over Bluetooth the loss is reported only after closing has ended |
| MESH-14 | While connected, leaving the page asks first. | O |
| MESH-15 | Messages that reach the companion meanwhile are shown, with the sender's name if known, and not lost. Its queue is emptied on connecting too. | O; the page empties the companion's queue, so the phone will not see them; F `companion:224-240`: a full queue drops new frames once no channel message is left to make room |
| MESH-16 | The companion's battery is shown as volts and an estimated percentage, 3.0 V as 0 and 4.2 V as 100, read on connecting and each minute. Outside 2.5 to 4.5 V nothing is shown. At 15 % or less it is warned that the companion may switch off. | F `examples/companion_radio/ui-new/UITask.cpp:128` at the companion's tag; O |

## Picking a repeater

| ID | requirement | evidence |
|---|---|---|
| MESH-20 | The companion's contacts of type repeater are listed, the last heard first, with name, when heard, and the path: unknown, direct, or through how many hops and which. They can be filtered by name and key. | O |
| MESH-21 | When heard is by the companion's clock, not the advert's. | F `chat:197-198`; H: a repeater heard seconds before showed as 232 days ago, by its own clock |
| MESH-22 | The number of hops and the hash of each are right for hashes of 1, 2 and 3 bytes. No known path is not taken for a number. | F `src/Packet.h:79-80`, `src/helpers/ContactInfo.h:6`; H: 2 and 3 bytes |
| MESH-23 | A hop that several contacts match names them all, and is not guessed. | O |
| MESH-24 | Choosing another repeater starts from nothing: no password, edits, limits or region changes carry over. | O: limits belong to one device |
| MESH-25 | Going back to the list reads the contacts again. | O |

## Logging in

| ID | requirement | evidence |
|---|---|---|
| MESH-30 | A password may be blank. The login is sent with at most its first 15 bytes. | F `repeater:92-100` takes a blank one from a companion it knows; `chat:616-617` |
| MESH-31 | The page offers to remember the password for this repeater, in this browser, not ticked. It is stored only after a login as admin, under the repeater's public key, and replaced by one that an update sets. Unticking forgets it at once. | O |
| MESH-32 | Only a login as admin goes on. As guest, the page says so and goes back to the password. | F `repeater:139,702`: commands from a guest are dropped without a word |
| MESH-33 | No answer along a known path: the path is forgotten and the login is sent once more, as a flood. | O; F `chat:624-632`: the companion never leaves a path by itself |
| MESH-34 | The user can ask for the flood at once, with a tick that is off for every login. | O |
| MESH-35 | Where a login will flood, the page says so before. | O |
| MESH-36 | After an answer to a flood, the contacts are read again, so that the path found is shown and used. | F `chat:353-357`, `repeater:131-133` |
| MESH-37 | No answer names the repeater in its heading (`NO-5003 Fløyen did not answer the login`), says that nothing was changed on it, lists the causes: wrong password, out of reach, a clock that is behind, and goes back to the password. | F `repeater:104-116`: none of them is answered; O (2026-12-22) |

## One request at a time

| ID | requirement | evidence |
|---|---|---|
| MESH-40 | Nothing is sent to the repeater or asked of the companion while another request is open, but fetching the messages it says are waiting, which is how a reply arrives (`companion:1415-1423`). | H: a contact list asked for while another request was open never answered |
| MESH-41 | Each command is sent as `xx\|command`, where `xx` is two of `0-9a-z`, not used for the last 1000 commands, and from a random start. A reply counts only if it comes from the chosen repeater and starts with a tag that its command was sent with. The tag is removed. | F `repeater:1235-1239`, the same from 1.15.0; H on every version in MESH-01 except 1.17.1 and EasySkyMesh 15.0.1 |
| MESH-42 | `region` alone and `region def …` are sent without a tag. | F `repeater:733-736`, `CommonCLI.cpp:903,910`: the reply has 161 bytes, a whole tree takes 160, and a tag moves it on by 3 |
| MESH-43 | A reply without a tag counts only for a command sent without one; for those of MESH-42, only if it starts with `*` or `Err`. | O |
| MESH-44 | Any other reply is late and is dropped. It is never taken for another command's. | H: replies made late on purpose put values on the wrong settings without this |
| MESH-45 | A command is at most 157 bytes before the tag. | F `BaseChatMesh.h:8`, 160 with the tag |
| MESH-46 | No command contains a control character (SET-04). | O |

## Waiting and asking again

| ID | requirement | evidence |
|---|---|---|
| MESH-50 | A request waits twice the time the companion estimates for it, and 3 s: at least 8 s, or at least 3 s for a login. The estimate is the one it gave when sending. | F `companion:1166-1171,1590-1594`, `repeater:59`; H 77 s for four on a broken path |
| MESH-51 | A command without an answer is sent again, up to four times in all, 0.5, 1 and 2 s apart. An answer to any of them counts. | O; H: in 10 of 13 first sessions one command went unanswered, and the second asking was answered |
| MESH-52 | Sent once only: `advert`, `reboot`, and what is typed in the console. | F `CommonCLI.cpp:196-209` |
| MESH-53 | A status request is asked again as a command is. The contact list and forgetting a path are asked twice, with 8 and 5 s to answer; the list has 8 s for each contact, as they come one by one. | O; F `companion:2392-2408`, `esp32/SerialBLEInterface.cpp:189-197`: one contact per turn, Bluetooth writes 60 ms apart |
| MESH-54 | A command unanswered after MESH-51, on a known path: the path is forgotten, a login floods, and if that is answered as admin, the command is asked again from the start. | O; H: 84 s in all, and the way was found again |
| MESH-55 | MESH-54 happens at most three times between these: a login, a read, "ask again". | O; each is a flood across the mesh |
| MESH-56 | Stop takes effect at once. A request in flight is given up, its reply dropped, and nothing more goes out. | H |
| MESH-57 | The second of two sendings of `region remove` that is answered `Err - not found` is done. | F `CommonCLI.cpp:1003` |

## Reading

| ID | requirement | evidence |
|---|---|---|
| MESH-60 | The name is the contact's, from the repeater's last advert, and shown as that. So is the position (MESH-71). | O; two commands fewer |
| MESH-61 | Read after login, in this order: `ver`, `get radio`, `get path.hash.mode`, `get advert.interval`, `get flood.advert.interval`, `get flood.max.unscoped`, the regions (REG-01 to REG-06), and the time since start, by a status request. The stored position is not read, nor is the owner info: not `get lat`, `get lon`, `gps advert` or `get owner.info` (the owner dropped them 2026-12-22). | F `repeater:216-225`; one value an exchange, about 1.5 s: H; O |
| MESH-62 | Read only when the user asks, by row: power; duty cycle; power saving; the delays; the position (`get lat` and `get lon`); owner info; loop detection and double acknowledgements; the two hop limits; gain reset, boosted and front-end gain. | O; each is an exchange, and they are seldom changed |
| MESH-63 | A value not read is shown as not read, is compared with nothing, and is not sent, unless the user sets it. Delays are the exception (chapter 08). | O |
| MESH-64 | Numbers are compared as numbers, to the precision of the setting. | F they are stored as floats: 869.618 is answered as 869.6179809 |
| MESH-65 | A value that is not valid here is shown as it is and not sent back (SET-08). Its row is not ticked. | O |
| MESH-66 | Unanswered after MESH-54: the page asks the user to ask again or leave it unknown. The time since start is not asked about: unanswered, it is unknown. Left alone for 10 s, it is unknown. For `ver` the choices are ask again and give up. | O |
| MESH-67 | Two commands in a row unanswered, asking the user included, end the read: an `Ask again` that is not answered ends it too. The page says that the repeater stopped answering, and offers to try again. | O |
| MESH-68 | Unknown values are named in the review, with a way to ask for just those. That keeps every edit. | O |
| MESH-69 | Progress, and each command with its reply and time, are shown while reading, in the terminal look of UI-80. The log has one height from the start, full when empty, so that the card never changes height as lines come; it then scrolls inside, with the newest line in view. The command waiting is its last line, with three dots for its reply (UI-80). Each line shows its round trip in seconds beside the signal, and above the bar are `n of about 10`, the time and the time left (what is asked is in the log, not beside the bar) (MESH-114); v2 showed only the signal and the round trip per line. v2 (measured 2026-12-22, desk 1280×800) does the same: a box about 300 px high, the card unchanged, scrolling to the newest line. Here it is `clamp(10rem, 38dvh, 22rem)`, the prompt's log on a phone `clamp(8rem, 24dvh, 12rem)`. | O |
| MESH-70 | The regions asked for by name (REG-05) are those of the place. If the place is known or moved only later, they are asked for then. | O |

## Where it stands

| ID | requirement | evidence |
|---|---|---|
| MESH-71 | The place is the position in the repeater's advert. The stored position is not read for it (MESH-61), so the plan is made from the advert's, and regions may be offered for removal from that place, ticked as REG-14 says. Reading the position row (MESH-87) does not move the place. | O (2026-12-22) |
| MESH-72 | The page does not compare the advert's position with the stored one, and says nothing of a GPS: the user can move the place (MESH-76), and the regions follow. | O (2026-12-22) |
| MESH-73 | An advert without a position gives no place. The place is then asked for (MESH-75), and what the user answers is where the repeater is put. | O |
| MESH-74 | Nothing is ticked for removal from a place that is not known; once it is, as MESH-71 says. | O |
| MESH-75 | The place is the repeater's position. Without one in its advert, the page asks where it stands, by search, map or the user's position, and nothing can be sent until it knows. The answer is for the plan, and is not shared unless the user ticks MESH-87. | O |
| MESH-76 | The user can move the place. Regions, name and settings follow. | O |
| MESH-77 | A place in no supported country is refused, naming the supported ones. If it is the repeater's own position, the page asks for another; the console works. | O |
| MESH-78 | The limits are the defaults, and the user's to change. | O |

## Review

One row for each group of settings, with what it is now and what it becomes, its own tick, and
a way to edit it. They come in the order below, but for timing, which comes first.

| ID | row | starts as | ticked at first, if it differs | evidence |
|---|---|---|---|---|
| MESH-80 | regions, with messages without a region passed or dropped | the plan (REG-10 to REG-33) | yes | O |
| MESH-81 | default region | recommended | yes | O |
| MESH-82 | hop limit of messages without a region | recommended | yes | O |
| MESH-83 | routing: path hash, loop detection, double acknowledgements | path hash recommended, the others the repeater's | yes | O |
| MESH-84 | adverts | recommended, hours by key (SET-40) | yes | O |
| MESH-85 | timing | found from the neighbours when sending (chapter 08) | yes | O |
| MESH-86 | radio: coding rate | recommended | yes, see MESH-94 | O |
| MESH-87 | position | `not read`, with `Read` (`get lat`, `get lon`), as power is; when the user has put the place somewhere else, or answered where it stands (MESH-75, MESH-76), it becomes a change, `not read → 60.39750°, 5.32410°`, or `old → new` once read; the lines are `set lat`, `set lon` and `gps advert prefs`, or `set advert.loc prefs` (SET-58). Never 0, 0. Unticked, the position stays as it is. | yes, if the place was put by the user and the value read, if any, differs | O (2026-12-22); F `chat:193-196`; SET-58 |
| MESH-88 | name | the template with the place read from its name, else a suggested one | no | O |
| MESH-89 | owner info | `not read`, with `Read`, until asked (MESH-62); then the repeater's, and unset is `not set` with why it is worth setting (UI-77). Typed without reading, it is sent as typed. `get owner.info` answers `> ` and the text, `|` standing for a new line; `set owner.info` takes the same, at most 119 bytes (`owner_info[120]`) | when typed | F `CommonCLI.cpp:577-586,730-740`, `CommonCLI.h:67`; O |
| MESH-90 | admin password | kept | when typed | O |
| MESH-91 | power; duty cycle; power saving; hop limits; receiver | the repeater's; duty cycle, power saving and receiver show the recommended beside it | no | O |

| ID | requirement | evidence |
|---|---|---|
| MESH-92 | A row that does not differ is listed apart, as already right, and can be edited. Editing a row ticks it. Unticking a row MeshNO suggested puts back the repeater's own value; ticking it again, the suggestion. A row does not move while it is being edited. | O |
| MESH-93 | Every row shows which lines it sends, and whether it restarts the repeater. Only the radio does. | F `CommonRadioPrefs.cpp:53`, `repeater:980-983`; every other setting here applies at once |
| MESH-94 | The radio row changes the coding rate only, and only on a repeater whose frequency, bandwidth and spreading factor were read and are its country's. On another channel it is blocked, with the way out: USB. Unread, it is not sent. | O; a wrong channel cuts it off |
| MESH-95 | The default region is not sent while the regions differ and are not ticked. | F `CommonCLI.cpp:957-977`: it looks names up by their beginning, and makes one it lacks |
| MESH-96 | From GPS needs `gps advert` read, and answered `> …`. Else the row says why and is blocked. | F `CommonCLI.cpp:390-416,482` |
| MESH-97 | `radio.fem.rxgain` and `radio.rxgain` are each sent only to a repeater that answered `> on` or `> off` to it. | F `CommonCLI.cpp:543-545@repeater-v1.17.0`; `CommonCLI.cpp:770-773@repeater-v1.15.0`: without it, the radio is answered |
| MESH-98 | The name row says that renaming changes how others find it, and to tick it only for one's own repeater. A problem with the name (SET-51 to SET-53), or no place part, blocks it, and the other rows can be sent. | O |
| MESH-99 | The row of MESH-82 says whether it touches this user: along a known path it does not, by flood it stops a login past that many repeaters. | F `RoutingPolicy.h:15-22` |
| MESH-100 | Power says that it is the radio chip's, and that an amplifier adds to it, with the country's limit. | O |
| MESH-101 | The regions can also be seen as a list, paired with the map: wanted, offered for removal, staying, added by hand. Regions are added and removed by hand there. | O |
| MESH-102 | Guest passwords are not touched. | O |
| MESH-103 | `board` is read before power can be raised. Not answered, power can only be lowered. | F `CommonCLI.cpp:285-286`, the same at 1.15.0, 1.16.0 and 1.17.1; CMD-07; O |
| MESH-104 | Raised and lowered are against what `get tx` answered; not answered, `set tx` is not sent. The choice starts at the repeater's own power. For an amplified board USB-28 (except where it starts) and USB-29 hold; for one not in the list, raising is warned about, with the reason of USB-47. | O |
| MESH-105 | Lowering is warned about: the repeater may no longer be heard, and may have to be fetched. | O |

## Sending

| ID | requirement | evidence |
|---|---|---|
| MESH-110 | The lines of the ticked rows are sent in this order: after tuning (chapter 08), `clock sync` (TIME-42); then as CMD-01, without `set repeat`, and with `powersaving`, `password`, `set tx`, `set radio` and `reboot` moved last, in that order. | O; each of those may end the conversation; F `CommonRadioPrefs.cpp:141-145`: `set tx` works at once |
| MESH-111 | Each is sent alone, as MESH-40 to MESH-57 say, and its reply judged by the table in chapter 06. A refusal stops the run. | O |
| MESH-112 | A line left unanswered stops the run, except `clock sync`. | O |
| MESH-113 | A stopped run says which line, that what was answered is set, and that changes to regions may be lost at the next restart unless `region save` was answered as done. After a silence, a stop or a lost companion it can go on from the first line not answered. After a refusal, the repeater can be read again into the review. | F `CommonCLI.cpp:913-917`; `:961,972`: `region default` saves the table too, but answers the same if that failed; O |
| MESH-114 | Progress shows the lines answered of all, the time so far and about how much is left, from the mean of the exchanges answered (to 1 s under 10 s, 5 s under a minute, else 10 s). It is muted, in figures of one width, seen at most once a second, and said politely only when one more is answered. A small ring turns in the accent colour from `Log in` until the review (logging in, the first read, between commands too), and in tuning's rounds; it is gone at a question, at the end or when stopped; where motion is reduced it is a still dot. The user can stop. Nothing in the site leaves the run without the user confirming it. | O (2026-12-22) |
| MESH-115 | After `region save` the regions are read again (REG-29); nothing else is read after a set: not `get flood.max.unscoped`, not `gps advert`. A set's own reply, judged by chapter 06's table, is the check. | O |
| MESH-116 | What was sent and answered is from then on what the repeater has, in the review and the list: the review after the run shows it in its rows (UI-83), so what was sent no longer differs; the values sent stand for it, not read back. | O |

## Restart

| ID | requirement | evidence |
|---|---|---|
| MESH-120 | `reboot` is sent once and not waited for. | F `CommonCLI.cpp:196-197` |
| MESH-121 | After 20 s the page logs in: blank, then a password just set, then the one used before. Up to six times, 10 s apart. Only a login as admin counts. | F `repeater:92-99,125-128`: a companion it knows needs none; H 27 to 30 s in all |
| MESH-122 | Not back: the page says that a first start can take minutes, and offers to wait again. It does not send `reboot` again. | O |
| MESH-123 | Back: the companion's clock is set, then `clock sync`. A clock that is ahead is not an error. Any other error is shown. | F `CommonCLI.cpp:210-219`; some boards lose their clock |
| MESH-124 | Then `get radio` is read and shown. | O |

## Done

| ID | requirement | evidence |
|---|---|---|
| MESH-130 | The page says what was set, and lists every line noted or unexpected. | O |
| MESH-131 | A new name is shown at once, also in the list, with the note that the companion learns it from the next advert. | F `chat:191` |
| MESH-132 | The user can have the repeater send an advert. It says why (other radios learn of the change from its next advert, in a few hours) and that an advert is a flood. It then looks at the contacts for up to 20 s until the new name and position are there, and says whether they were: `Sent (OK - Advert sent). Your companion heard it and now lists it as …`. The button then reads `Send another`. | F `CommonCLI.cpp:206-209`; O |

## Console

| ID | requirement | evidence |
|---|---|---|
| MESH-140 | After login, a console sends what the user types: as typed, without a tag, once, one at a time. It is off while the page itself is sending. | O; a line may not be safe to repeat |
| MESH-141 | Every command to this repeater, whoever sent it, stands in one history, with its reply, how long it took, and how well the companion heard the reply; no clock time is shown. | O |
| MESH-142 | Refused, with the reason: more than 160 bytes; a control character; and what works only over USB: `erase`, `log` alone, `stats-…`, `set freq`, `get prv.key`, `get acl`. | F `CommonCLI.cpp:280,472-479,607,711`, `repeater:1264` |
| MESH-143 | Asked about first: `set radio`, `tempradio`, `poweroff`, `shutdown`, `set repeat off`, `reboot`, `clkreboot`, `start ota`, `set prv.key`, `password`, and any `set tx`. Each says what it does; `set tx`, that too much can damage an amplified board and too little can lose the repeater. | CMD-07; O |
| MESH-144 | Commands that never answer (`reboot`, `clkreboot`, `poweroff`, `shutdown`) are not waited for. | F `CommonCLI.cpp:190-201` |
| MESH-145 | Passwords are shown as dots, as USB-39. | O |
| MESH-146 | A line typed here does not change the review. | O |

## Seeing the path

What the map shows of it is chapter 10 (MAP-49 to MAP-97). The page uses what comes
anyway; what costs the air is sent only when the user asks.

| ID | requirement | evidence |
|---|---|---|
| MESH-150 | Each sending is recorded as direct or flood, from the companion's answer, and each answer as having come direct, or by flood over how many hops. | F `companion:453`, `chat:478-488` |
| MESH-151 | When the companion says a contact's path changed, the contact is read again, and the new path replaces the old. The push itself names the contact only. | F `companion:409-412` |
| MESH-152 | Dropped on 2026-12-22, with `Test the path`: the review shows no path card and no trace is sent. | O |
| MESH-153 | Dropped on 2026-12-22, with `Who it hears`. The neighbours are read only by tuning (TIME-50). | O |
| MESH-154 | Dropped on 2026-12-22: the status read after login (MESH-61) gives the time since start only; `How it fares` and its notes are not shown. | O |
| MESH-155 | The packets the companion hears are looked at only to find our own flood passed on (MAP-93). Nothing else of them is kept or shown. | F `companion:291-302`, `Dispatcher.cpp:199` |

## Not proven on hardware

More than one hop. Bluetooth. MESH-43. The region plan, removal included, on any version.
A companion older than 1.18.0 with all of the above (1.15.0, 1.16.0 and 1.17.1 were tried with
login, read and one setting).
