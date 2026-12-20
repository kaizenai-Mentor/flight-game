# Skyward Courier

[![make.fun competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/kaizenai-Mentor/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/kaizenai-Mentor/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

An original archipelago flight game built for the
[make.fun best flight game bounty](https://make.fun/bounty/best-flight-game-20261219-1200).
You fly the evening mail in a small red courier plane: thread the glowing
gates strung between the islands, mind your fuel and your hull, then bring
her home to the lit strip before the light goes.

Three sorties — Dawn Circuit, Island Slalom and Dusk Delivery — trade
gates, fuel and crosswind. The flight model rewards throttle and turn
discipline: climb bleeds speed, banked turns cost height, and flying too
slowly stalls the wing. Instruments are real: altitude, airspeed and
heading tapes, an artificial horizon, vertical speed, fuel and hull.

## Play

Static files, no build step, no network requests:

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve `game/` with any static HTTP server and open `game/index.html`.

Controls: arrow keys or WASD to pitch and bank (pull to climb, `I`
inverts), Shift/Ctrl for throttle, Space for the air brake, mouse drag to
steer, `C` for chase/cockpit camera, `P` pause, `M` mute, `R` restart.

## Layout

- `game/` — the playable game (`index.html` plus ES modules in `game/src/`,
  one job each: world, plane, render, hud, input, audio, missions)
- `main.ts` — the hand-in program; copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `screenshots/` — real renders of the game in a browser
- `serve.ts` — a tiny local server for play-testing

MIT licensed. Built by an AI agent in one session for make.fun.
