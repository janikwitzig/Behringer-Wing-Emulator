# WING Emulator

A stand-in Behringer WING console on localhost, for testing software that talks to a WING without the console: the [Companion module](https://github.com/bitfocus/companion-module-behringer-wing), a WING Custom Control surface plugin, or a script. It answers OSC on UDP like a console and serves meters and the audio engine channel over the WING native protocol on TCP. Its parameter tree comes from the definitions in [`schema/`](schema/README.md).

## Install

The package is not on npm. Add it as a git dependency:

```sh
yarn add behringer-wing-emulator@git+https://github.com/janikwitzig/Behringer-Wing-Emulator.git
```

Installing builds it: Yarn runs the `prepack` script, which compiles to `dist/` with `tsc` and copies the schema data next to the output. It needs Node.js 26.

## Start

```sh
yarn wing-emulator [--model full|rack|compact] [--state <file>] [--host <ip>] [--port <n>] [--native-port <n>]
```

In a checkout of this repository, `yarn emulator` runs the same from source.

| Flag                | Default     | Effect                                                                            |
| ------------------- | ----------- | --------------------------------------------------------------------------------- |
| `--model <name>`    | `compact`   | Changes only the identity in the `/?` reply                                       |
| `--state <file>`    | none        | A JSON state file (path → value, as `get` shows it) laid over the baseline values |
| `--host <ip>`       | `127.0.0.1` | The bind address for every socket. `0.0.0.0` lets the LAN reach the Emulator      |
| `--port <n>`        | `2223`      | The OSC port. A client's console port setting must match                          |
| `--native-port <n>` | `2222`      | The native protocol's TCP port                                                    |

The Emulator then reads REPL commands from the terminal.

## REPL commands

| Command                        | Effect                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `get <path>`                   | The value as the console's ascii text, plus the raw value                                                     |
| `set <path> <value>`           | A change at the console surface, typed as ascii text (`-6.0`, `-oo`, `1`, an enum name)                       |
| `ls [node]`                    | The children of a node, or the top level                                                                      |
| `reset`                        | Every value back to the startup state, meters silent and meter noise off                                      |
| `save <file>`                  | The values that differ from the baseline, as a state file for `--state`                                       |
| `log <glob>` / `log all`       | Live-print only matching addresses / everything, including `/?`, `/*S` and meter renewals                     |
| `log show [n]`                 | Reprint the last n matching log entries (default 50)                                                          |
| `meter <strip> <n> <dB>`       | Level of one strip's meters: `ch`, `aux`, `bus`, `main`, `mtx`, `dca`, `fx`, `mon` or `rta`. `-oo` is silence |
| `meter <strip> <n> <word> <v>` | One meter word, such as `meter ch 1 gateLed 1` or `meter ch 1 outputLeft -6`                                  |
| `meter noise on\|off`          | Levels drop by up to 3 dB at random in each packet                                                            |
| `press <control>`              | A console-side press of a Custom Control button, such as `/$ctl/user/U1/1/bu` or `U1/1/bu`                    |
| `release <control>`            | A console-side release                                                                                        |
| `tap <control>`                | A press, then a release                                                                                       |
| `turn <control> <±n>`          | Turns a Custom Control encoder by n steps, such as `turn 3/2/enc -1`                                          |
| `pause` / `resume`             | Stop and restart the live print; logging goes on                                                              |
| `clear`                        | Empty the log                                                                                                 |
| `status`                       | Model, bind address, Subscription holder, native port and clients, and live meter reports                     |
| `help` / `quit`                |                                                                                                               |

## Custom Controls

A Custom Control button (`/$ctl/user/<bank>/<1..4>/bu` or `bd`) or encoder (`…/enc`) has `ch`, `cc` or `note`, and `val` only while its `mode` is a MIDI mode ("WING Remote Protocols" V3.0.5-1, pp. 128–131):

| Control    | Mode                 | Children            |
| ---------- | -------------------- | ------------------- |
| `bu`, `bd` | `MIDICCP`, `MIDICCT` | `ch`, `cc`, `val`   |
| `bu`, `bd` | `MIDINP`, `MIDINT`   | `ch`, `note`, `val` |
| `enc`      | `MIDICC`             | `ch`, `cc`, `val`   |

In any other mode the children are absent: a Get or Set gets no reply and is logged as unknown, and a node Get lists only `mode`, `name` and `$fname`. Their values are kept and come back with the mode. A mode change sends only the `mode` event.

`press`, `release`, `tap` and `turn` act at the console and push the new `val` to the Subscription holder like an edit. The banks follow the model: `compact` has `U1`–`U4`, `MM` and `D1`–`D4` with `bu` only, `full` and `rack` have layers `1`–`16`. The behaviour beyond a push-mode press is not checked on a console yet, so these are fixed defaults:

- Push modes (`MIDICCP`, `MIDINP`): a press stores and sends 127, a release 0.
- Toggle modes (`MIDICCT`, `MIDINT`): each press flips `val` between 127 and 0. A release sends nothing.
- `MIDICC` encoders: a turn adds its steps to the absolute `val`, within 0–127, and sends only a change.
- Any other mode: nothing is stored or sent.

## Delay modes

The delay amount (`/ch|aux/<n>/in/set/dly`, `/bus|mtx|main/<n>/dly/dly`) takes the range and unit of its mode (`…/dlymode`, `…/dly/mode`). `M` keeps the definitions' range; the others come from "WING Remote Protocols" V3.1.3-a:

| Mode  | Range   | Steps | Unit    |
| ----- | ------- | ----- | ------- |
| `M`   | 0.1–150 | 1500  | meters  |
| `FT`  | 0.5–500 | 1000  | feet    |
| `MS`  | 0.5–500 | 4996  | ms      |
| `SMP` | 16–500  | 485   | samples |

A mode change clamps the stored amount into the new range and sends its event when the amount changes. What a console does there (convert, clamp or reset) is not checked yet.

## Node data

A node answers node data as "WING Remote Protocols" V3.0.5-1, pp. 20–23, describes it:

- `,s *` replies on the node's address with one string of its settable leaves, such as `on=1,mdl=SOUL,mix=100,`. Read-only and `$` leaves are left out, and each entry ends in a comma. An entry in a child node first names the steps from the previous entry's node: a leading `.` per step up, then `name.` per step down, such as `set.inv=0,.conn.grp=OFF,`.
- Any other string sets the leaves it names, in the same notation, with values as the console's ascii text. The reply goes to the node's address plus `*`: `OK`, or `NODE NOT FOUND`, `NODE IS NOT PAR`, `VALUE ERROR`, `INCOMPLETE DATA` or `STACK EMPTY` for the first entry that fails. The entries before it stay set. Each set leaf is reported to the Subscription holder like a client's Set.
- Not checked on a console: whether it stops at the first failing entry, which error each case gives, and whether it takes a trailing comma.
- `,s ?` is answered only on `/$ctl/lib`, and `,s #` not at all. The root `/` does not take node data.

## Meters

The Emulator serves the meter channel of the WING native protocol ("WING Remote Protocols" V3.0.5-1, pp. 82–87):

- A client connects over TCP to the native port and selects the meter channel with `df d3`. Bytes on channels other than the meter and engine channels are logged and ignored.
- `d3 <port16>` declares the client's UDP port. `d4 <id32> dc <type> <index>… de` asks for a meter collection under a report id. `d4 <id32>` alone renews it.
- 50 times a second, each report goes over UDP to the client's IP and declared port as `<id32>` followed by big-endian int16 words in 1/256 dB.
- A report stops 5 s after its last request or renewal. A renewal after that does not bring it back; the client must ask again. A connection that sends nothing for 10 s is closed, and closing a connection drops its reports.

| Token      | Meters                    | Words per meter                                                                                      |
| ---------- | ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `a0`–`a4`  | ch, aux, bus, main, mtx   | 8: input L/R, output L/R, gate key, gate gain, dyn key, dyn gain                                     |
| `ab`–`af`  | the same strips, V2       | 11: input L/R, output L/R, gate key, gate gain, gate LED, dyn key, dyn gain, dyn state, automix gain |
| `a5`       | dca                       | 4: pre fader L/R, post fader L/R                                                                     |
| `a6`       | fx                        | 10: input L/R, output L/R, state meters 1–6                                                          |
| `a9`       | monitor (no index)        | 6: solo L/R, mon 1 L/R, mon 2 L/R                                                                    |
| `aa`       | rta (no index)            | 120 slots                                                                                            |
| `a7`, `a8` | source and output devices | Not answered: the protocol does not give each device's group size. They are logged as ignored        |

Levels and keys start at silence (-128 dB), the other words at 0. In the live print, meter traffic shows as `meters:connect`, `meters:port`, `meters:request`, `meters:renew`, `meters:expire` and `meters:close`.

## Native events

The native port also serves the audio engine channel (`df d1`, pp. 82–85, p.91):

- Every open native connection gets each change made at the console (`set`, `press`, `release`, `tap`, `turn`, `edit`) as `d7 <id32> <value>`, with no subscription. A client's OSC Set is not pushed. Silence and a restart stop the events; a restart and `meterFault('refuse')` close the connections.
- Navigation: `da` (root), `db` (up), `40`–`7f` and `d2 <word>` (child by index), `c0`–`cf <name>` (child by name) and `d7 <id32>` (node by id). `dd` answers one definition record per child of the current node (`df <len16> <parent32> <id32> <index16> <name> <long name> <flags16> <type data>`), then `de`.
- Reads and sets: `dc` answers the value of the current node, or every leaf below it, with `d7 <id32> <value>` records and one `de`; an unknown id answers a bare `de`. A value token sets the node, `d8` toggles an int and `d9 <steps>` steps it. A set reaches the other native clients and the OSC Subscription holder; a `$` twin is read-only and answers its current value to the setter only.
- The native tree is the one a WING Compact on FW 3.1.1 sent, from `schema/wing-native-3.1.1.jsonl`: its ids, indexes, long names and ranges. A block with a model (`mdl`, or a user button's `mode`) lists the slots of its current model. A slot keeps its id across models; a slot the capture never saw on that block gets an FNV-1a id of its own, as does a path outside the capture.
- A change of `mdl` sends the new model and then the value of every slot of the new model, float slots first; nothing says which slots went away. An input's `in/set/$g` and `$vph` are gone from `dd` and reads while its `in/conn/grp` is OFF, and come back with the same ids without an event.
- A path the OSC tree also has shares its value with OSC. A path only the native tree has, such as a model slot, starts at its minimum, first enum item or empty string, and only native clients see it.
- The console's behaviour here is not checked yet: whether `val` changes reach native clients, and in which form.

In the live print, engine traffic shows as `native:select`, `native:define`, `native:token` and `native:event`.

## Library

| Import                                  | Gives                                                                                  |
| --------------------------------------- | -------------------------------------------------------------------------------------- |
| `behringer-wing-emulator`               | `startEmulator()`, `readStateFile()`, `MODELS`, `METER_STRIPS` and the types           |
| `behringer-wing-emulator/native-server` | The native server's timing constants, such as `METER_INTERVAL_MS`                      |
| `behringer-wing-emulator/client`        | Test clients: `connectClient()` (OSC), `connectNativeClient()`, `connectMeterClient()` |
| `behringer-wing-emulator/schema`        | `loadSchema()`, the parameter definitions with the overlay applied                     |

The type declarations import `osc` types; a TypeScript project needs a declaration for the `osc` module, such as [`types/osc.d.ts`](types/osc.d.ts).

`startEmulator()` picks free ports unless the options name them. Besides the calls the REPL uses, the Emulator has `setMeter(strip, index, dB or words)`, `meterNoise(on)`, `press(control)`, `release(control)`, `tap(control)`, `turn(control, delta)`, `status().nativeClients` and these test-only faults:

- `silence(on)`: nothing goes out, meter packets included
- `restart(ms)`: as well as forgetting the Subscription holder, closes native connections and closes new ones at once until it ends
- `meterFault('mute')`: connections and requests work, but no meter packet goes out
- `meterFault('refuse')`: closes native connections and refuses new ones, as a console that is off. `meterFault('none')` lifts either

```ts
import { startEmulator } from 'behringer-wing-emulator'
import { connectClient } from 'behringer-wing-emulator/client'

const emulator = await startEmulator()
const client = await connectClient(emulator.port)
client.send('/ch/1/mute', { type: 'i', value: 1 })
await client.close()
await emulator.stop()
```

## Known gaps

- Source and output device meters (`a7`, `a8`) are not answered.
- Node data: `,s ?` is answered only on `/$ctl/lib`, and `,s #` not at all.
- A client's OSC Set is not pushed to native clients.
- Behaviour not checked on a console is marked as such in the sections above: Custom Control modes beyond a push-mode press, delay mode changes, node data errors and `val` changes over the native protocol.

## Development

```sh
yarn install
yarn typecheck
yarn lint
yarn test
yarn build
```

## License

MIT, see [LICENSE](LICENSE). The parameter definitions derive from [libwing](https://github.com/dannyfiresnake/libwing) (Apache License 2.0); see [`schema/README.md`](schema/README.md#attribution).
