# 06 New repeater over USB

Sends the command block and the region plan (chapter 04) to a repeater on a USB cable, from
the browser. Which lines the block holds, and their order, is chapter 04; the words shown are
chapter 11. The table of replies serves chapter 07 too.

Evidence: **F** firmware, as `file:line` at tag `repeater-v1.18.0` unless another is given
(`main.cpp` is `examples/simple_repeater/main.cpp`, the others are in `src/helpers`). The serial
loop and the replies were compared at 1.15.0, 1.16.0, 1.17.0, 1.17.1 and 1.18.0; a difference
that matters is named. **E** EasySkyMesh, as chapter 14. **H** hardware result. **O** a decision of the project.

## The run

| step | sent | changes the repeater |
|---|---|---|
| 1 connect | nothing | no |
| 2 wait | `ver` until answered | no |
| 3 keep awake | `get role`, `powersaving`, then `powersaving off`, unless it was off | yes, undone if the run ends before step 6 |
| 4 read | `board`, `get tx`, `get public.key`, `gps advert`, the regions (REG-01 to REG-06) | no |
| 5 questions | nothing; only what USB-27, USB-47 and USB-49 ask | no |
| 6 send | `time`, the block, then the regions, read again after `region save` (REG-29) | yes |
| 7 finish | the block's last two lines, `powersaving …` and `reboot` | yes |

## Before connecting

| ID | requirement | evidence |
|---|---|---|
| USB-01 | Where the browser offers no access to serial ports, sending is disabled, the reason is given, and the block can still be copied. | O |
| USB-02 | Sending waits until the user has entered an admin password or ticked that none is to be set. With none, the page says the repeater keeps the one it has, and that a new one has the factory password. | O; over USB the stored password cannot be told from the factory one |
| USB-03 | An admin or guest password over 15 bytes in UTF-8 is refused with the reason. | F `CommonCLI.h:31,39`, `CommonCLI.cpp:269,514` cut it without a word |
| USB-04 | The user chooses the port in the browser's own dialog. Choosing none, and a port that cannot be opened, each give their own message, with what to try. | O |
| USB-05 | If the position will be shared, the page says so, with the coordinates, before sending. | O |

## Lines

| ID | requirement | evidence |
|---|---|---|
| USB-06 | The port is opened at 115200 baud. | F `main.cpp:39` |
| USB-07 | A command is its UTF-8 bytes followed by one carriage return. | F `main.cpp:135-143` |
| USB-08 | A command is at most 158 bytes without the carriage return. None longer is ever sent. | F `main.cpp:25,135-147`; at 1.15.0 to 1.17.1 a longer one is never completed |
| USB-09 | No command contains a control character (SET-04). A value that holds one, wherever it came from, is refused before anything is sent. | F `main.cpp:142,149`: a carriage return ends a command, so the rest of the value would run as another |
| USB-10 | A command is sent only when the one before it is finished (USB-12, USB-13), except in step 7. | O |

## Replies

The repeater echoes each character it reads, then prints a line feed, runs the command and
prints two spaces, `->`, a space, the reply, and a carriage return with a line feed (F `main.cpp:140,150,162`). A
reply may span several lines, with line feeds alone between them. Other output, such as a start-up message, may come at any time.

| ID | requirement | evidence |
|---|---|---|
| USB-11 | A reply belongs to the command whose echo, alone on its line, was the last one before it. Only a line that starts with two spaces and `->` is a reply. `->` inside an echo is not one, and all other output is ignored. | F `main.cpp:135-163`: strictly one command at a time; *unproven on hardware* |
| USB-12 | A command is finished at the first carriage return with line feed after its reply began, however long the port was silent before. A line feed alone does not end it. | F `main.cpp:156-163`: nothing is printed until the command has run; `RegionMap.cpp:293-297` puts line feeds in `region` and `region def` replies |
| USB-13 | A command with no reply after 8 s is unanswered; `ver` in step 2 after 2 s. | O; with 10 s from power-up (USB-24), 4 s is too long |
| USB-14 | An unanswered command in steps 3 to 6 is sent once more. If that is unanswered too in step 6, the run stops. | O; every command in the block replies, and repeating one does no harm |

## Waiting and identifying

| ID | requirement | evidence |
|---|---|---|
| USB-15 | `ver` is sent until it is answered with a version, for at most 150 s. After 6 s the page says it is waiting, for how long, and that the first start can take two minutes. The user can cancel. | H Heltec V4, 1.18.0: opening the port restarts it, and the first start after a full erase took 99 s |
| USB-16 | Unanswered after 150 s: the page says nothing was sent, and lists the likely causes: not repeater firmware; still starting, or asleep (press reset and connect at once: EasySkyMesh 18 may sleep after ten seconds); the port in use elsewhere; wrong port or a charge-only cable. | H Heltec V4 with EasySkyMesh 17.1.6: asleep, its port is listed but dead until reset, then must be opened anew |
| USB-17 | Firmware older than MeshCore 1.16.0 is refused, naming the version found. Nothing has been changed. | O; F at 1.15.0 `region def` and `flood.max.unscoped` are absent, and an ESP32 sleeps for up to 30 minutes, `main.cpp:161-162@repeater-v1.15.0`, which USB-26 would leave waiting to restart |
| USB-18 | A version newer than any known is treated as the newest known. | O |
| USB-19 | A version reply from EasySkyMesh (`PowerSaving` and a number) is read as the MeshCore release it is built on, and both are shown. The number itself is never taken for a MeshCore version. Releases and their base are in chapter 14. | H Heltec V4, EasySkyMesh 15.0.1 and 17.1.6 |
| USB-20 | Unless `get role` answers `> repeater`, the run stops. Another role is named, with how to install repeater firmware; no answer stops as in USB-34. Nothing has been changed. It is asked first, so that nothing but a repeater gets `powersaving off`. | F `CommonCLI.cpp:753-754`; room server and sensor builds answer `room_server` and `sensor`, `examples/simple_room_server/MyMesh.h:80`, `examples/simple_sensor/SensorMesh.h:44` |
| USB-21 | The public key picks the flood advert's hour as in chapter 04. If it is not read, the unkeyed hour is used and the block says so. | F `CommonCLI.cpp:750-752`; O |
| USB-22 | The block is made again for what was read (key, board, power, GPS, regions) and answered before step 6, and what is shown is what is sent. | O |
| USB-23 | Nothing that changes the repeater is sent before `get role` has answered `> repeater`, and after that only USB-24 until step 6. | O |

## Power saving

| ID | requirement | evidence |
|---|---|---|
| USB-24 | If `powersaving` answers `on`, in any case of letters, or does not answer, `powersaving off` is sent at once, before anything else is read. Not answered as done, the run stops. | F `main.cpp:208-216`: it sleeps from 2 minutes after start, and serial input does not keep it awake; E `main.cpp:33-37,226-233@PowerSaving-v18`: from 10 s after power-up on an ESP32 with USB of its own, start-up included; H Heltec V4, EasySkyMesh 17.1.6: held 150 s at step 5, every line answered |
| USB-25 | If the run ends after USB-24 and before step 6, for whatever reason, `powersaving on` is sent where it was found on. If that is not answered as done, or it was not known, the page says that power saving may be off. | O |
| USB-26 | The last two lines are written together, in one write, and no reply is awaited. | F `main.cpp:135-142,208-216`: one line is read per pass, and it may sleep before the next; H Heltec V4, 1.18.0: lines sent one by one after `powersaving on` were lost |

## Questions

| ID | requirement | evidence |
|---|---|---|
| USB-27 | If `board` names an amplified board (chapter 14) the run waits for the user to choose a power, if the power setting (SET-12) is above that board's suggested one or above what `get tx` answered, or if the country has a limit and the output at the setting is above it or not known. No answer to `board` or `get tx` stops the run. | F `CommonCLI.cpp:285-286`; `CommonRadioPrefs.cpp:141-145` sets the chip, without a cap; O |
| USB-28 | The choice runs from 1 to the most the board takes, starts at the suggested setting, or at what `get tx` answered if that is lower, and shows the estimated output in dBm and mW, or that it is not known. | O |
| USB-29 | Above the country's power limit it is warned against but allowed, as cable loss may make up for it. Above the board's damage limit it cannot be chosen. | O |
| USB-30 | The user can stop at any question. Nothing but power saving (USB-25) has been changed. | O |
| USB-47 | If `board` is not in the list of amplified boards and `get tx` answers a lower power than the setting's, the run waits: the user keeps what the board has, which is chosen at first, or takes the setting's. The page says why: a board may have an amplifier that is not in the list. Kept, `set tx` is not sent. | O; F `CommonRadioPrefs.cpp:137-139`, `examples/simple_repeater/MyMesh.cpp:903`: a new board has the power it was built for |
| USB-48 | A repeater's regions are handled as chapter 04 says (REG-10 to REG-32), by the same plan as over the mesh. | O |
| USB-49 | If REG-12 or REG-19 offers any region, the run waits with the list (REG-14, REG-15) and its ticks, until the user goes on. | O |
| USB-50 | If REG-18 applies, the run stops before step 6, saying so. | O |
| USB-51 | The questions are asked together, not one after the other. | O |

## Sending

| ID | requirement | evidence |
|---|---|---|
| USB-31 | The first line of step 6 is `time` and the browser's clock in seconds since 1970, UTC. | F `CommonCLI.cpp:210-219,228-238`; `main.cpp:159`: `clock sync` cannot work over USB |
| USB-32 | Each reply is judged by the table below, after removing spaces at both ends. | F as cited there |
| USB-33 | A refusal stops the run. Nothing more is sent, and the repeater is not restarted. | O |
| USB-34 | A run that stops says which line, and that: earlier settings are stored; radio settings apply at the next restart; changes to regions may be lost then, unless `region save` was answered as done; and that sending again is safe. | F `CommonRadioPrefs.cpp:49-53`, `CommonCLI.cpp:889-904,913-917`; `:961,972`: `region default` saves the table too, but answers the same if that failed |
| USB-35 | Loss of the connection in any step is reported as that, with what was sent. In step 7 it is expected. | O |
| USB-36 | Progress shows the lines answered of all, and each line with its state and reply. | O |
| USB-37 | The port is closed at the end of every run, however it ended. | O |
| USB-38 | During steps 1 to 6 nothing in the site may leave the send view without the user confirming it. | O |

| reply | means | evidence |
|---|---|---|
| starts with `OK` or `ok` (also to `region put` and `set repeat`); `on` or `off` to `powersaving`, also followed by ` - …`; `default scope is now …`; `password now: …`; starts with `*` to `region def` | done | F `CommonCLI.cpp:271,443,447,456,903,962,973`, `RegionMap.cpp:288-296` |
| `(ERR: clock cannot go backwards)` to `time` | done: the clock was already set | F `CommonCLI.cpp:237` |
| `ERR: clock cannot go backwards` to `clock sync` | done: the clock is ahead | F `CommonCLI.cpp:218` |
| any other reply to `clock sync` that does not start with `OK` | noted, the run goes on | O |
| `Err - not found` to a `region remove` sent a second time (USB-14, MESH-57) | done: the first one worked | F `CommonCLI.cpp:1003` |
| anything but done to `gps on` or `gps advert <value>` | not on this board; noted, the run goes on | F `CommonCLI.cpp:346-438`: GPS builds only, and `gps toggle not found` where no GPS is fitted |
| `Error: unsupported` or `unknown config: …` to `set radio.rxgain …` or `set radio.fem.rxgain …` | not on this board; noted, the run goes on | F `CommonRadioPrefs.cpp:126-134`; the front-end's only some boards take; at 1.18.0 in their own `handleCommand`, before that `CommonCLI.cpp:543@repeater-v1.17.0` |
| starts with `Err`, `Error` or `Unknown`, any case, and not above | refused: the run stops | F `CommonCLI.cpp:482,696,536,876` |
| anything else | unexpected: shown as a warning, the run goes on | O |

## Passwords

| ID | requirement | evidence |
|---|---|---|
| USB-39 | A password is shown as dots in the block, the progress and any copied log, also in the repeater's reply. A guest password that a country publishes is shown. | F `CommonCLI.cpp:271-272` echoes it; O |
| USB-40 | Copying the block includes the passwords, and the page says so. | O |
| USB-41 | No password is put in the address. | O |
| USB-42 | When a run stops, its log can be copied, and the country's chat link is offered. | O |

## After

| ID | requirement | evidence |
|---|---|---|
| USB-43 | When all lines are sent, the page names the repeater and says it is restarting. It lists every line that was noted or unexpected, and never counts one as unanswered. | O |
| USB-44 | It then says what to do: see it in a companion on the country's radio settings, install it where it will stay, and tune its timing from there after a day. | O |
| USB-45 | It says how long an ESP32 board with power saving on listens on USB after it starts: two minutes; with EasySkyMesh 18 or newer five, or ten seconds if it has USB of its own. With those, both are said. | F `main.cpp:31,212-214`; E `main.cpp:33-37,226-233@PowerSaving-v18`; `-v19` the same, `main.cpp:32-34,215-221`, but awake while USB has something pending |
| USB-46 | Pasting by hand: the page says to send one line at a time and wait for each reply, and the last two together (CMD-10). | F `main.cpp:135-166` |

## Not proven on hardware

USB-11 and USB-12 on any board. EasySkyMesh 18: whether step 3 is done within its ten seconds, whether USB
comes back after it has slept, and USB-26 on it. After its first start, which can take longer than that,
it may be asleep before anything can be sent. The region plan and USB-47. The whole run on nRF52 boards, on boards with a USB-to-serial chip,
and on Android. What an nRF52 does on USB with power saving on.
