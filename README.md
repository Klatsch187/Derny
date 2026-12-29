# Derny

Runs your workouts on a Wahoo KICKR over Bluetooth, plans your training, and learns from every ride how fit you are.

A derny is the little motorbike that paces riders around a velodrome. Here the workout is the lap: every step is a block on the track, its height is the power, its colour is the zone.

![Home screen on a laptop, with sample data](docs/home.png)

<img src="docs/cadence.png" width="720" alt="The ride screen three times: 91 rpm in orange, 76 rpm with a dark infield and the word Faster, 107 rpm with a white infield and the word Slower">

**[Download for Android](https://github.com/Klatsch187/Derny/releases/latest/download/Derny.apk)** or **[open it in the browser](https://klatsch187.github.io/Derny/)**

**Status:** ridden with a real KICKR CORE 2 and a COROS watch since December 2026. Every version is tested with simulated ones, in the browser and on an Android emulator.

## What it does

- **Rides:** ERG control, cadence range, automatic pause, reconnects, picks up a ride after a crash
- **Best now:** say how many minutes you have, and the ride page shows the workout that fits the moment
- **[Routes](#routes):** the bike course of Ironman Switzerland Thun and 12 other roads, with map, heights and watts for every slope
- **Workouts:** 13 included, or your own in a few lines of text; imports `.zwo`, `.erg`, `.mrc`, exports `.zwo`
- **[Plans](#training-plans):** sprint triathlon to Ironman, long ride, higher FTP or fitness, around your strength training
- **[Fitness](#your-fitness):** FTP, zones and plan follow your heart rate, your effort and your best efforts
- **[Races](#races):** predicted times, and what a goal takes
- **Body:** HRV and resting heart rate in a 2-minute morning check, weight, sleep
- **Data:** every second as `.fit` or `.csv`, offline, optional log in your own private GitHub repository

The Android app also finds your devices by itself, keeps riding behind other apps, and shrinks to a small window.

## Get it

### Android app

<img src="public/app-qr.svg" width="148" align="right" alt="QR code that leads to the download">

1. Open [the download](https://github.com/Klatsch187/Derny/releases/latest/download/Derny.apk) on the phone and tap the finished file.
2. Allow your browser to install apps. On newer Samsung phones, pause Auto Blocker first (Settings > Security and privacy).
3. Allow "Nearby devices" when you connect the KICKR.

Android 8 or newer. Install new versions over the old one, your rides stay.

Derny isn't in the Play Store. During 2027 Google will start to check who made an app, also outside the store. An app like this one then needs either [a free account for hobby developers](https://developer.android.com/blog/posts/android-developer-verification-rolling-out-to-all-developers-on-play-console-and-android-developer-console) or a one-time setting on the phone. What is installed keeps working.

### In the browser

[klatsch187.github.io/Derny](https://klatsch187.github.io/Derny/) needs Web Bluetooth:

| System | Browser |
| --- | --- |
| Windows, macOS | Chrome or Edge |
| Android | Chrome |
| Linux | Chrome with `chrome://flags/#enable-experimental-web-platform-features` |
| iPhone, iPad | [Bluefy](https://apps.apple.com/app/id1492822055) should work, untested |

### From the source

```sh
npm install
npm start        # http://localhost:4173, needs Node 22.12
```

## Your first ride

1. Set your FTP, weight and maximum heart rate. No FTP? Start with 2 x your weight in kilos and call it a guess, or ride the ramp test.
2. Close Zwift and the Wahoo app.
3. Turn the pedals, press "Ride this" and connect the KICKR and your strap or watch.
4. Press "Start" and pedal.

Keyboard: space pauses, left and right change the step, up and down the intensity. No bike at hand? Use the demo trainer.

### The ride screen

The trainer holds the watts, so the cadence is the big number, with its range below.

| Infield | Meaning |
| --- | --- |
| Zone colour | cadence in range |
| Dark | pedal faster |
| White | pedal slower |

The range sits around your usual cadence. Your own workouts can ask for another one (`@95`). If your legs are about to stall, the trainer lets go for a moment, except in a test.

Tap "ERG" to set the resistance yourself. The watts then move into the middle.

### With a COROS watch

1. Hold the back button on the watch and open "Broadcast HR".
2. Press "Connect" next to "Heart rate" and choose the watch.

The Android app shares the watch with the COROS app. For a laptop, switch off Bluetooth on your phone first. Leave the KICKR to Derny: "Broadcast HR" doesn't work while the watch is connected to a sensor. Most watches don't send what HRV needs, so type in last night's number (COROS app: Progress > Overnight HRV).

## Training plans

![Week 12 of an Ironman plan on a laptop, with sample data](docs/plan.png)

Pick a goal, a date, your time per day, your strength training and where you are now. Derny says whether it fits, recommends one of three plans and puts every session on a day. Move or ease any of them, or export them as a calendar file.

| Rule | |
| --- | --- |
| Growth | about +10% a week, every 4th week 60% |
| Easy time | 80 to 90% in most plans |
| Long run | +10% at most |
| Taper | half the hours in the last 1 to 3 weeks |
| Leg day | counts as hard, nothing hard the day after if your week allows it |
| Upper body | no load, goes anywhere |
| Same day | intervals before legs, best with a 3 h gap |
| Before an event | 1 leg day a week, none in the last 10 days |

The plan changes with you:

| What happened | What comes next |
| --- | --- |
| Too hard | same step again |
| Not finished | one step easier |
| Ended early, but no harder than planned | same step again |
| Much too easy | one step skipped |
| 2 signs of tiredness, or an unplanned leg day | an easy day |
| Many sessions missed | the rest is planned anew |

Skip a session, and Derny shows what else you could do, with the hours and the load your week would have:

| Way | What changes |
| --- | --- |
| Another day | only this session |
| Change the week | up to 3 sessions swap days, or an easy one makes room |
| Spread it | a short one on another day, longer easy rides, a new one if a day is free |
| Only 30 min | same day, same watts, fewer intervals |

It weighs hard days in a row, tired legs, your time per day and a day off. If nothing is better than skipping, it says so.

### With the course of your race

For Ironman Switzerland Thun (4 July 2027) the plan knows the road:

| Session | On the course |
| --- | --- |
| Long rides | from its start or up to its end in turns, later more than a lap |
| Sweet spot, tempo, threshold | same intervals, each ends on top of one of its climbs |
| Race effort | from climb to climb |
| Race day | watts for every climb, and when you should be on top of it in both laps |

Pick the race when you make the plan. If you already have an Ironman plan, Derny asks once.

### Best now

On days without a planned ride, the ride page suggests one for the minutes you have:

| Situation | Suggestion |
| --- | --- |
| Tired, or something hard today | easy spin |
| Hard yesterday or tomorrow, 3 hard days in a week, or late evening | easy |
| Missed a session of this week that still fits | that one, cut to your time |
| Nothing missed in your plan | easy |
| No plan, 90 min and no long ride for a week | long ride |
| No plan otherwise | intervals, above threshold and at threshold in turn |

The arrows lead to all other workouts. A planned ride can be cut to your minutes too, and still counts.

"How it works" in the app links the studies. [`tests/unit/plan.test.ts`](tests/unit/plan.test.ts) checks the rules for hundreds of made-up riders.

See a doctor first if you have a heart, kidney or metabolic condition, or get chest pain, dizziness or unusual shortness of breath when you train.

## Your fitness

![The fitness page on a laptop, with sample data](docs/fitness.png)

After each ride Derny compares your heart rate, how hard it was and what you held with what it expected. The FTP follows by +3% or −4% per ride at most, a guess faster. After a test it changes at once, but never beyond what the test showed. You can undo each step on the ride's page, or switch it off in the settings. A slow heart with heavy legs means tired, so it doesn't count.

With made-up riders, a guess that was 15% wrong was about 3% off after twelve weeks ([`tests/unit/fitness.test.ts`](tests/unit/fitness.test.ts)). Real riders are messier.

### Races

![The race page on a laptop, with sample data](docs/races.png)

Triathlons, a time trial, Alpe d'Huez or your own distance: your time today, on race day, and what a goal time takes. The ride comes from air, tyres and gravity, run and swim from your 10 km and 400 m. Wind, heat and sleep are not in it.

## Routes

| Road | km | m up |
| --- | --- | --- |
| Ironman Thun, 1 or 2 laps or a part | 89.6 a lap | 990 |
| Albispass | 4.7 | 320 |
| Greifensee | 19.9 | 100 |
| Oberalppass from Andermatt | 10.9 | 610 |
| Zürich hills, close to the lap of the 2024 World Championships | 26.7 | 460 |
| Alpe d'Huez | 13.7 | 1100 |
| Gotthard, Tremola | 13.2 | 930 |
| Emmental over the Lueg | 33.8 | 500 |
| Lake Thun | 49.2 | 310 |
| Grosse Scheidegg from Meiringen | 17.5 | 1370 |
| Klausenpass from Linthal | 22.5 | 1300 |
| Grimselpass from Innertkirchen | 26.8 | 1540 |
| Lake Zürich | 66.0 | 170 |

Choose easy, steady or hard: the longer the road, the fewer watts. Uphill it asks for up to a sixth more than on the flat, downhill for less than half. During the ride a map follows you, with the heights ahead, the slope and your speed. Every step ends where its part of the road does, so with less intensity it takes longer.

The trainer holds the watts of the slope, not the slope itself. With ERG off you set the resistance, and your watts move you along.

## Writing workouts

One step per line, or tap a block to adjust it.

| Text | Meaning |
| --- | --- |
| `10m 45-70%` | ramp, in % of FTP |
| `5x 3m 105%, 2m 55%` | 5 rounds |
| `3x (8x (30s 120%, 30s 50%), 4m 50%)` | 3 sets |
| `90s 200w @95 "Fast legs"` | watts, cadence, message |
| `20m z2` | middle of a zone, `z1` to `z6` |
| `5m free` | no target |
| `# note to self` | ignored |

Times: `90s`, `1m30s`, `1:30`, `1h`.

## Where your data lives

On your device. Your rides only leave it with one of these, both in the settings:

- **GitHub log:** one commit per ride in your own private repository, which also syncs your devices. It needs a fine-grained token for that one repository, stored on your device. Public repositories are refused.
- **Backup:** everything in one file.

Uninstalling the app or clearing the site data deletes your rides. The app, the website and `localhost` each keep their own.

Once a day the app asks GitHub for a new version. When you look at a route, the pictures of its map come from swisstopo (Alpe d'Huez: IGN), who see your IP address and which part of the map it is. Without a connection you see the road without the map.

## How the numbers are made

| Number | How |
| --- | --- |
| Load | 100 is one hour at FTP, from normalized power. Off the trainer an estimate from time and effort; leg days count three quarters, other strength training nothing |
| FTP | from heart rate, effort, best efforts and tests, each weighted by how much it says (Kalman filter) |
| Form | average daily load over 42 days minus the one over 7 days |
| HRV | RMSSD, without missed and extra beats |
| Heart rate | without the parts that can't be right, because the same ride showed 20 bpm more at fewer watts. Exports keep them |
| Heart drift | change of power per heartbeat from the first to the second half |
| VO2 max | from the power for 5 min and your weight, formula by Sitko and others (2021) |
| Endurance | how fast power falls beyond an hour, from your longest ride and your hours a week |
| Time on a road | from air, tyres and gravity on every 200 m, for your FTP, weight and bike |
| FTP from tests | 75% of the best minute (ramp), 95% of the best 20 min |

For training, not for diagnosis.

## If the trainer won't connect

- **Not in the list:** turn the pedals, stay close. Android: allow "Nearby devices". Mac: allow Chrome under Privacy & Security > Bluetooth.
- **"Another app controls the trainer":** close the others completely.
- **Pairing request:** accept it, then connect again.
- **Heart rate:** a strap that is paired with the KICKR (KICKR Bridge) is picked up from the trainer.
- **COROS watch connected but silent,** although "Broadcast HR" is open: Settings > Apps > COROS > Force stop.

## Development

```sh
npm run dev        # with live reload
npm test           # unit tests
npm run e2e        # browser tests against the simulated KICKR, needs Chrome
npm run build      # into dist/
```

| Folder | What is in it |
| --- | --- |
| `src/lib/ble` | Bluetooth: connection, FTMS control, decoding, demo devices |
| `src/lib/ride` | the ride engine, the session around it, summaries |
| `src/lib/workout` | workout language, editing, import and export |
| `src/lib/metrics` | power, heart rate, zones, form |
| `src/lib/fitness` | the learning FTP, tiredness, race predictions |
| `src/lib/route` | roads, their maps and heights, how to pace them |
| `src/lib/plan` | goals, how the weeks grow, sessions, strength training, advice, changes on the way |
| `src/lib/store`, `src/lib/sync` | local database, GitHub log |
| `src/lib/strava` | the connection to Strava, switched off for now ([backlog](BACKLOG.md)) |
| `src/ui` | screens, charts, the velodrome |
| `src/native`, `android` | what the Android app does differently, and its shell ([Capacitor](https://capacitorjs.com)) |
| `tests/e2e/fake-bluetooth.js` | the simulated KICKR, strap and COROS watch for browsers |
| `tests/android/kickr.py` | the same as real Bluetooth devices, for the Android emulator |

The trainer is controlled through the standard Fitness Machine Service (FTMS), so other FTMS trainers should work too.

### Android

With Node 24, Java 21 and the Android SDK:

```sh
npm run build && npx cap sync android
cd android && ./gradlew assembleRelease
```

### Publishing

Every push to `main` is tested and goes to the website. A version tag builds the Android app, rides a workout with it on an emulator and puts it up for download. A push to a branch named `android` does the same without publishing.

```sh
npm version minor && git push --follow-tags
```

Android only accepts updates signed with the same key. The workflow made that key once and keeps it in a draft release named `signing-key`, which only people with write access to this repository can see. Don't delete it.

## Maps and roads

The lines of the roads are made from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, and available under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Heights and maps: © [swisstopo](https://www.swisstopo.admin.ch/), for Alpe d'Huez © [IGN](https://www.ign.fr/). The course in Thun follows the organiser's [map for residents](https://bit.ly/radstrecke) as of 14 December 2026. Derny has nothing to do with Ironman or its organiser.
