# Sovereign City 3D
### Build What You Own

A third-person founder simulation for kids, teens, and young adults. Walk the city, find a real problem, name your business, pitch your neighbors face to face, hire a team, raise funding, and build a tower with your name on it.

**Play now:** [matpcul-tech.github.io/Sovereigncity3D](https://matpcul-tech.github.io/Sovereigncity3D/)

Designed to help young people see themselves as builders. Concepts like revenue, profit, churn, and equity arrive through play, never a lecture.

## What it is

Sovereign City is a 3D open-world business simulation that teaches entrepreneurship through consequence. You start with a dream and $5,000, walk a living city, make decisions, and see the results.

- **12 industries to found:** Music, Food, Tech, AI, Fashion, Acting, Agency, Infrastructure, Education, Sports, Arts, Local Services.
- **5 stages of growth:** Ideator, Hustler, Builder, Scaler, Sovereign.
- **Real economics:** revenue, expenses, churn, equity, burn rate, automation, community investment.
- **Founders Commons:** a shared co-op town where every player's building appears in everyone else's world.

## Founder Mode: the tabletop companion

Founder Mode is the physical board game that teaches the same ideas without a screen.

- **Same 12 industries. Same five stages. Same win condition: sovereignty.**
- Print-and-play kits are free on the [Founder Mode Print Kit page](https://matpcul-tech.github.io/Sovereigncity3D/print-kit.html): rulebook, junior rules, player mat, cards, tokens, cheat sheet, and facilitator card.
- The tabletop edition works in classrooms with no devices at all.

## How to play (digital)

- **Mobile:** use the on-screen joystick to move. Drag the right side of the screen to look around. Tap the interact button when it appears.
- **Desktop:** WASD or arrow keys to move. Mouse drag to look. E or Enter to interact.

**First steps:**
- Find Marcus Webb in The Grind first
- Read the Community Board to pick your industry
- Pitch neighbors face to face to get customers
- Buy the Empty Lot at 5 customers
- Scale to 15 customers to unlock Innovation Row
- Invest in the Sovereign District for a permanent revenue boost
- Automate at the Tech Hub, hire a GM, run 7 profitable days hands-off
- Your tower rises in the Skyline as you approach Sovereignty

**Easter egg:** push the joystick all the way at Stage 2 to skate. Watch for the goose.

## Class codes and town codes

One code is one shared town. A **class code** is that code at school. A **town code** is the same kind of code at home with friends. The same letters join the same town.

Founder names only. No accounts, no emails, no passwords. Leave the code blank to play alone on this device.

### School: class code

1. **Pick a class code.** Any 6 letters or numbers, for example `ROOM12`.
2. **Share the game link** with the class:
   `https://matpcul-tech.github.io/Sovereigncity3D/?session=true&code=ROOM12&duration=40`
3. **Open the [Facilitator Dashboard](https://matpcul-tech.github.io/Sovereigncity3D/facilitator.html?code=ROOM12)** on your laptop.

### Home: town code

Pick a town code and share it with friends. On the title screen, tap **Home** and type that code.

### Shared town backend

Group play (shared towns, cloud saves, the Hall of Fame, and the facilitator dashboard) runs on Neon Postgres behind a Neon Function (`neon/scapi`). The browser talks to it through `neon-client.js`. Without a connection the game still runs in solo mode on the device.

## Trailer Mode

A five-act, 30-second cinematic commercial the game films by itself. Load a game with a named business first.

- **Desktop:** open the browser console (F12) and run `Trailer.start()`. Capture with OBS Studio.
- **Mobile:** open the game with `?trailer=true` and use your phone's screen recorder.

## Tech stack

- **Three.js r128:** 3D rendering, procedural textures, shadows
- **Web Audio API:** generative per-zone soundtrack, no audio files
- **HTML5 Canvas:** minimap, facade textures, floating reward text, tutorial arrows
- **Vanilla JavaScript:** the playable site is static files, no build step needed to host it
- **Neon Postgres and Neon Functions:** shared towns and saves
- **Vite and Capacitor:** project tooling and Android / iOS app shells

## Run locally

```bash
git clone https://github.com/matpcul-tech/Sovereigncity3D.git
cd Sovereigncity3D
python3 -m http.server 8000
```

Open http://localhost:8000. The Vite scripts (`npm run dev`, `npm run build`) and Capacitor builds (`npm run build:android`, `npm run build:ios`) are also available.

## Deploy

Pushes to `main` run the GitHub Actions workflow `.github/workflows/deploy.yml`, which publishes the static site to GitHub Pages.

## The company

Sovereign City is a product of **Sovereign Shield Technologies LLC**, Ada, Oklahoma.
Founded by an enrolled Chickasaw citizen building sovereign infrastructure for nations and communities.

*"Pick up enough crumbs, you get a loaf of bread."*

**Halito. Chokma. Yakoke.**

## License

All rights reserved. Sovereign Shield Technologies LLC, 2026.
