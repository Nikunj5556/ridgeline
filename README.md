# Ridgeline • Overland for the web

The entire game client is in public/index.html. It contains the renderer, game logic, menus, audio synthesis, Supabase client, replay tools and third-party licence notices. Edit the named script sections directly. No bundler, CDN or asset server is needed to ride offline.

## Play in a browser

Open public/index.html directly in a recent browser with WebGL 2. For online play deploy the entire project below. A local file cannot run Vercel functions. To test the local server, use Node 22.12 or newer and run these commands from the extracted project root.

```sh
npm ci
npm test
npm start
```

Open http://127.0.0.1:4173. The local server reads variables from its process environment. To test a connected staging project, copy .env.example to .env, fill it in and run `node --env-file=.env tests/local.mjs` instead of npm start. Keep .env private.

## Connect Supabase and Vercel

1. Create a Supabase project. In its SQL Editor run the entire db/Ridgeline.sql file. It targets a fresh Supabase database with the standard auth schema, roles and Realtime extension. Re-running the initial schema is supported. For future changes use versioned migrations.
2. In Authentication enable email/password signups and **Confirm Email**. Test registration with two real inboxes. Accounts that were automatically confirmed while confirmation was disabled must be reviewed separately. Configure transactional SMTP for production. Set Site URL and redirect allowlist to the deployed HTTPS origin, including its trailing slash. Use a separate staging project for preview builds.
3. Import the extracted project root into Vercel as an Other project. Keep public as the output directory. The api folder belongs at the project root. There is no frontend build step. Do not upload node_modules, a real .env or a credentials file.
4. Set the three server environment variables in the desired Vercel environment. Redeploy after changes. The .env.example file shows names only.

| Variable | Value and use |
|---|---|
| SUPABASE_URL | HTTPS project URL without a trailing slash |
| SUPABASE_ANON_KEY | Public anon JWT or publishable key, sent to the client |
| SUPABASE_SERVICE_ROLE_KEY | Privileged server credential used by api/profile.js only for database operations. Never include in the HTML or client logs. |

5. Check /api/config on the deployed site. Its response must contain only url and key. A 503 response means configuration is incomplete or rejected. /api/profile requires a verified user's bearer token. The server determines rider identity from Supabase Auth and checks profile revisions. The browser cannot choose another rider's ID through this endpoint.
6. Check Database → Publications → supabase_realtime for rl_rooms and rl_riders. Test the two-account procedure below. Enable rate limits and abuse protection at the hosting and Supabase layers before exposing rooms publicly.

## Progress and accounts

Guest progress uses browser localStorage. First verified login seeds an empty account from the current device and origin. Existing cloud progress is loaded on sign-in. A downloaded file and a hosted page have separate local storage. Keep the same deployment URL to retain browser saves. Start from the same origin when upgrading a guest profile. The cloud profile includes bikes, equipment, presets, progress, times, wear, settings and completed expedition legs. Large replay and ghost files stay on the device. Replay stores the most recent finished ride in IndexedDB. Storage may be cleared by the browser.

Allow the cloud save to complete before switching devices. A concurrent device revision conflict stops upload. Reload to fetch the current cloud version. The cloud profile is a convenience save for single-player use. Edited guest saves can affect career progress. They cannot set the server race balance.

## Network play

Select Online, register, confirm the email and sign in. Use Create room or enter an eight-character code. Each verified account receives 1,000 race credits once. Stakes are 0, 25, 100 or 250 race credits. The database debits on entry and settles the entire pot once for the first finisher. Credits cannot be bought, sold, cashed out or converted into any real-world reward. There is no payment code. Do not enable money, merchandise or external credit markets.

A lobby supports 2–8 riders. The host starts a five-second countdown. A cancellation before launch refunds the whole room. A disconnected rider can return through Online. Rooms time out after 10 minutes in the lobby or 35 minutes on course. Expiration and refunds are processed on the next authenticated room access, including reopening Online. No external scheduler is needed for that behavior. A lost participant in a relay must reconnect or the group must wait for expiry.

Network sessions share seven standardized routes. The online rule set normalizes bike performance, width and hazards. The server advances distance, steering, resistance, charge and obstacle hits from control inputs. Barrier hits slow and recenter the rider. Realtime Postgres Changes delivers rider and room updates. The input response carries an authoritative snapshot as a fallback. The client extrapolates short gaps. This is a casual server-timed racing implementation, not a dedicated high-frequency physics server. High latency can affect steering and results. No claim of tournament-grade anti-cheat is made.

Team Relay is cooperative and free. Riders take equal sections in join order. The next rider takes over automatically and teammates spectate the active rider. The final rider is stored as the finisher. Competitive team-versus-team scoring is outside this build.

### Two-account deployment test

- Use separate browser profiles. Check that an unverified account cannot enter multiplayer.
- Finish a guest event, register, verify and confirm the same garage loads on a second device.
- Create a 25 race CR room and join. Verify both see 975. Cancel to verify both return to 1,000.
- Create a new room. Start and confirm both clients see each other, the countdown and obstacle penalties. Disconnect and rejoin. Check that the winner ends with 1,025 and the other rider with 975. Reopening results must not pay twice.
- Test a free relay, stage transfer, timeout, cloud conflicts and an unavailable server. Run under realistic loss and latency. Monitor database CPU, change event fan-out, quotas and abuse. The development tests use local PostgreSQL and a mocked transport. They do not validate Supabase delivery or SMTP.

## Ride guide

Use Events on the route screen to select a mode. Pick a map and review conditions before riding.

| Control | Function |
|---|---|
| W, A/D, S | Pedal, steer, brake |
| F, B | Front and rear brakes in Simulation |
| Shift, Space | Boost, hop |
| Q / E | Shift down / up with manual gears |
| I / K | Weight forward / back |
| J / L | Spin / flip while airborne |
| H | Stop and hold for field repairs |
| C, R, P | Camera, reset, pause |
| 1–4 | Expedition water, warmth, power, food |

**Expedition.** Ten legs cover 100 km. The journey supplies touring equipment and uses Simulation handling. Water, warmth, charge, stamina, repair inventory and component damage carry forward. The short course-specific survival gauge refills at gates. The long-distance gauges need supplies. Use the five shared supply packs wisely. Stop at camp to repair, buy spare kits or exit. Completed stages are saved. Failed or interrupted stages restart at camp.

**Delivery.** Carry fragile cargo. Impacts, skids and rough landings cost integrity. Meet the deadline with cargo remaining.

**Bike Park.** Steer freely in a 460 × 480 m arena. Find the low side of the ramps, approach at speed and land straight. Try several ramps and score 2,500 within three minutes.

**Workshop.** Marketplace → My garage → Workshop & loadouts. Save three setups per bike. Check tyre fit before purchasing. A test ride is a 600 m loan with no permanent purchases or earnings. Simulation Career persists component wear. Field repairs help serious failures. Full servicing costs credits. The starter frame stays in the collection. Compare steering, grip, mass and landing support before selling. Bike value falls with wear.

**Replay.** Finish a ride and choose Replay. Scrub or slow playback. Camera options include rider, chase, drone, orbit and free movement. Use WASD, Q/E and arrows for the free camera. H hides the controls and Esc exits. Adjust the lens slider for depth of field. PNG captures the rendered game. Best 15 s centres a clip around a scoring event or peak speed. Export clip writes a silent WebM video using WebCodecs where supported and falls back to real-time recording where available. Short recordings export at their available duration. Keep the tab visible. Capture uses the current render resolution. The replay reconstructs sampled movement, so particle motion and some model details can differ from the live run.

## Project map

- public/index.html contains the playable client. Look for data-source attributes to find the game sections. Keep the script order and licence notices intact.
- api/config.js reads the environment and returns the public URL and browser key.
- api/profile.js checks a signed-in user before reading or writing that account’s cloud save. Supabase Auth and Realtime run through the embedded browser SDK. Room actions call rl_play.
- db/Ridgeline.sql contains schema, access policies, game functions, ledger and publication setup. It is identical to the previous Overland schema. Existing installations on that schema need no change.
- tests/database.mjs runs against local PostgreSQL via PGlite with stand-in users. tests/api.mjs mocks Auth and PostgREST. tests/local.mjs serves the game and both API routes for development.
- vercel.json selects public as the output directory. Deploy the project root to include the API. No actual credentials are provided.

## Reference links

- [Supabase keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Email authentication](https://supabase.com/docs/guides/auth/passwords)
- [Supabase Realtime Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes)
- [Vercel Node.js functions](https://vercel.com/docs/functions/runtimes/node-js)
