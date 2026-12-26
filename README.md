# Derny

Runs your own workouts on a Wahoo KICKR over Bluetooth, plans your training for a goal like an Ironman, and learns from every ride how fit you are.

A derny is the little motorbike that paces riders around a velodrome. Here the workout is the lap: every step is a block on the track, its height is the power, its colour is the zone, and the infield turns the colour of what you are doing right now.

![Home screen on a laptop, with sample data](docs/home.png)

<img src="docs/ride.png" width="300" alt="Riding an interval on a phone">

**[Download for Android](https://github.com/Klatsch187/Derny/releases/latest/download/Derny.apk)** or **[open it in the browser](https://klatsch187.github.io/Derny/)**

**Status:** ridden with a real KICKR CORE 2 and a real COROS watch since December 2026. Every version is tested with simulated ones, in the browser and on an Android emulator over Android's own Bluetooth.

## What it does

- Plans your weeks for a goal: a triathlon from sprint to Ironman, a long ride, a higher FTP or getting fit ([more](#training-plans))
- Plans around your strength training, so that hard rides stay away from tired legs
- Learns from every ride: your heart rate, how hard it felt and what you held move your FTP, your zones and the plan ([more](#your-fitness))
- Shows your fitness in detail, predicts races and says what a finishing time takes ([more](#races))
- Controls the trainer's resistance (ERG mode) from workouts you write in a few lines of text
- Imports `.zwo`, `.erg` and `.mrc` files, exports `.zwo`
- Puts your cadence in the middle, because the trainer holds the watts: too slow and the screen goes dark, too fast and it goes white ([more](#the-ride-screen))
- Takes your heart rate from a strap or a [COROS watch](#with-a-coros-watch)
- Waits for your first pedal stroke, pauses when you stop, eases back in when you go on
- Reconnects by itself, and picks up a ride after a crash or an empty battery
- Records every second and exports `.fit` (Strava, Garmin, intervals.icu) and `.csv`
- Leads you through putting a ride on Strava, which is free. A connection that does it by itself is in the [backlog](BACKLOG.md)
- Works out load, zones, best efforts, heart rate drift and recovery, and form
- Measures HRV and resting heart rate in a two-minute morning check, and tracks weight and sleep
- Has a ramp test and a 20-minute test for your FTP
- Works offline, and can commit every ride to a private GitHub repository

The Android app also finds your KICKR and your strap or watch again by itself, keeps riding while you use other apps, and can shrink to a small window on top of them.

## Get it

### Android app

<img src="public/app-qr.svg" width="148" align="right" alt="QR code that leads to the download">

1. On the phone, open [the download](https://github.com/Klatsch187/Derny/releases/latest/download/Derny.apk), for example with this code, and tap the finished file.
2. Android asks whether your browser may install apps. Allow it once. On newer Samsung phones you first have to pause Auto Blocker, under Settings > Security and privacy.
3. Open Derny. When you connect the KICKR for the first time, allow "Nearby devices".

It needs Android 8 or newer. The app tells you when there is a new version; install it over the old one and your rides stay.

Derny isn't in the Play Store. During 2027 Google will start to check who made an app, also outside the store. An app like this one then needs either [a free account for hobby developers](https://developer.android.com/blog/posts/android-developer-verification-rolling-out-to-all-developers-on-play-console-and-android-developer-console) or a one-time setting on the phone. What is installed keeps working.

### In the browser

[klatsch187.github.io/Derny](https://klatsch187.github.io/Derny/) works where the browser has Web Bluetooth:

- **Windows, macOS:** Chrome or Edge
- **Android:** Chrome, though the app is more comfortable
- **Linux:** Chrome, after switching on `chrome://flags/#enable-experimental-web-platform-features`
- **iPhone, iPad:** the usual browsers can't do it. The free [Bluefy](https://apps.apple.com/app/id1492822055) browser should, but nobody has tried it with Derny yet.

After the first visit it also opens without a connection.

### From the source

```sh
npm install
npm start
```

This opens `http://localhost:4173`, with Node 22.12 or newer. Bluetooth works there too, because browsers trust localhost.

## Your first ride

1. Set your FTP, weight and maximum heart rate. If you don't know your FTP, start with twice your weight in kilos and call it a guess. Your rides correct it, and the "FTP ramp test" workout finds it in 25 minutes.
2. Close Zwift, the Wahoo app and anything else that may hold the trainer.
3. Turn the pedals so the KICKR wakes up, pick a workout, press "Ride this" and then "Connect". Choose the KICKR in the list.
4. Connect a heart rate strap the same way, if you have one. A [COROS watch](#with-a-coros-watch) works too.
5. Press "Start" and pedal.

The screen stays on by itself. In the Android app you can switch to other apps during the ride: Derny shrinks to a small window, and goes on even if you close that. In a browser, keep Derny in front.

On a laptop you can put the numbers in a small window too, and use the keyboard: space pauses, left and right change the step, up and down the intensity.

There is a demo trainer on the start screen if you want to look around without a bike.

### The ride screen

While the trainer holds the watts, your legs only decide how fast they turn: slower means pushing harder, faster means pushing less. So the cadence is the big number, with the range for this step below it. The colour of the infield says how hard the step is. When you are too slow it goes dark, when you are too fast it goes white.

<img src="docs/cadence.png" width="640" alt="The same step three times: 91 rpm in orange, 74 rpm with a dark infield and the word Faster, 108 rpm with a white infield and the word Slower">

The range sits around the cadence you usually ride, which Derny learns from your rides. A workout you write yourself can ask for another one (`@95`). If your legs are about to stall, the trainer lets go for a moment, except in a test.

Switch off "Trainer holds the target" and the watts move into the middle, because then they are up to you. The light for the cadence can be switched off in the settings.

### With a COROS watch

1. On the watch, hold the back button and open "Broadcast HR".
2. In Derny, press "Connect" next to "Heart rate" and choose the watch.

The watch only talks to one device at a time. In the Android app, Derny shares the connection that the COROS app on the same phone has. For a browser on a laptop, switch off Bluetooth on your phone first, or the watch won't be in the list.

"Broadcast HR" doesn't work while the watch itself is connected to a sensor, so leave the KICKR to Derny.

A watch usually only sends how fast your heart beats, not the time from beat to beat. Then the morning check can't measure HRV with it, and Derny tells you. Enter last night's number instead; the COROS app shows it under Progress > Overnight HRV.

## Training plans

![Week 12 of an Ironman plan on a laptop, with sample data](docs/plan.png)

Open "Plan" and pick a goal. Derny asks for the date, the time you have on each day of the week, your strength training and what you trained lately. Then it

- says honestly whether that fits, and what would help if it doesn't: more time, a later date or a smaller goal,
- recommends one of three plans (steady, easy or hard, short and sharp) and shows the season, the first week and the biggest one before you decide,
- puts every ride, run and swim on a day, with the reason for it, and your strength training next to them.

Today's ride waits on the start screen and is ticked off when you have ridden it. Swims, runs, strength and rides outside you tick off yourself; all but the upper body count towards your fitness as well. You can move a session, make it easier or leave it out. A calendar file puts the plan into any calendar app.

**The plan changes with you:**

- All watts follow your FTP, and that learns from your rides.
- After a hard session Derny looks at how much of it you did, whether your legs kept up and how hard you say it was. Too hard, and the same step comes again. Not finished, and the next one is a step easier. Much too easy, and you skip one. The session says why it isn't what the plan had first.
- When two signs of tiredness come together (your heart beats faster than usual, rides feel harder than they should, HRV is low), or you trained your legs the day before without the plan knowing, it offers an easy day instead of a hard one.
- If you miss a lot, it offers to plan the rest again from where you are.

**Strength training** comes on top of your hours. Tell Derny how many leg days and upper-body sessions you do in a week, how long they are, and which days if those are always the same. What you do there is up to you; Derny only plans when:

- A leg day counts as a hard day. Nothing hard comes the day after if your week allows that, and if it doesn't, Derny says so and names better days.
- Training for other muscles hardly matters for riding, so it goes wherever there is room.
- Both can share a day with a ride, or get days of their own if you prefer. Intervals then come before the legs; otherwise the order makes no difference.
- Light weeks and the last weeks before an event have one leg day, the last ten days none.

The rules for the rest, in short: hours grow by about a tenth a week, every fourth week is lighter, 80 to 90 percent of the time is easy in most plans, the long run never grows by more than a tenth, and the hours come down by about half before the event. "How Derny plans" in the app explains them and links the studies behind them. [`tests/unit/plan.test.ts`](tests/unit/plan.test.ts) checks them for hundreds of made-up riders.

A plan is no substitute for a doctor. See one first if you have a heart, kidney or metabolic condition, or get chest pain, dizziness or unusual shortness of breath when you train.

## Your fitness

![The fitness page on a laptop, with sample data](docs/fitness.png)

You don't need a test to know where you stand. After each ride Derny compares

- your **heart rate** in the steady parts with what it should be at these watts,
- **how hard it was**, which it asks you right after the ride, with how hard it should have been,
- **what you held** with what your FTP promises.

From that it works out your FTP and how sure it is. Your workouts and zones follow in small steps, by 3% up or 4% down per ride at most. The ride tells you what changed and why, and you can take it back. If your heart is slow but your legs are heavy, that is tiredness and not fitness, so then the heart rate doesn't count. "Learn from my rides" in the settings switches it off.

It needs at least one of the first two, best both. [`tests/unit/fitness.test.ts`](tests/unit/fitness.test.ts) tries it on dozens of made-up riders with good and bad days: an FTP that was guessed 15% wrong ends up about 3% off after twelve weeks. Real riders are messier than that.

### Races

![The race page on a laptop, with sample data](docs/races.png)

Pick a triathlon, a time trial, Alpe d'Huez or a long ride with your own distance and climbing. Derny predicts your time today and what training can make of it until race day. Enter a finishing time and it says what is missing in watts, and in running and swimming, and how long that usually takes. It also shows what saves most time, for example aero bars or ten more watts.

The ride comes from a physical model of air, tyres and gravity, the run and the swim from your times over 10 km and 400 m. It doesn't know the wind, the heat or how well you slept, so take it as a good guess. "How Derny works this out" in the app names the studies behind it.

## Writing workouts

One step per line. Tap a block in the profile to adjust it without typing.

| Text | Meaning |
| --- | --- |
| `10m 45-70%` | ten minutes, rising from 45 to 70 percent of FTP |
| `5x 3m 105%, 2m 55%` | five rounds of work and rest |
| `3x (8x (30s 120%, 30s 50%), 4m 50%)` | three sets, each followed by a longer rest |
| `90s 200w @95 "Fast legs"` | watts instead of percent, a cadence and a message |
| `20m z2` | the middle of a zone, `z1` to `z6` |
| `5m free` | no target, you choose the grade |
| `# note to self` | ignored |

Times can be written as `90s`, `1m30s`, `1:30` or `1h`.

## Where your data lives

In the app or the browser, on your device. No ride leaves it unless you use one of these:

- **Training log on GitHub** (Settings): one commit per ride in a repository of your own, with your plan and everything else next to it, and the way to share data between phone and laptop. Derny refuses public repositories, because rides contain health data. It needs a fine-grained token that can only read and write the contents of that one repository. The token is stored on your device.
- **Backup file** (Settings): everything in one file.

Uninstalling the app or clearing the browser's site data deletes your rides, so use the training log or the backup file. The app, the website and `localhost` each keep their own data. Both ways move it from one to the other.

The Android app leaves its data out of Google's cloud backup. Once a day it asks GitHub whether there is a new version.

## How the numbers are made

| Number | How |
| --- | --- |
| Load | 100 is one hour at FTP, from normalized power. For everything off the trainer an estimate from time and effort. Leg days count three quarters of that, other strength training nothing |
| FTP | an estimate from heart rate, effort, best efforts and tests, each weighted by how much it says (a Kalman filter) |
| Load over 6 weeks and 1 week, form | average daily load over 42 and 7 days, and the difference |
| HRV | RMSSD of the beat-to-beat intervals, after removing missed and extra beats |
| Drift | change of power per heartbeat from the first to the second half |
| VO2 max | from the power you should hold for five minutes and your weight, formula by Sitko and others (2021) |
| Endurance | how fast power falls beyond an hour, judged by your longest ride and your hours a week |
| FTP from tests | 75 percent of the best minute (ramp), 95 percent of the best 20 minutes |
| Distance | what the power would give you on a flat road |

They are for training, not for diagnosis.

## If the trainer won't connect

- **It isn't in the list.** Turn the pedals and stay within a few metres. On Android, allow "Nearby devices" for Derny (or Chrome) in the settings. On a Mac, allow Chrome under Privacy & Security > Bluetooth.
- **"Another app is controlling the trainer."** Only one app can control it. Close the others completely.
- **A pairing request appears.** Accept it, then connect again.
- **Heart rate:** straps connect directly. A strap that is paired with the KICKR in the Wahoo app (KICKR Bridge) is picked up from the trainer.
- **The COROS watch is connected but sends nothing,** although "Broadcast HR" is open: close the COROS app completely, in Android's settings under Apps > COROS > Force stop.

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
| `src/lib/fitness` | what rides say about the rider: the learning FTP, tiredness, race predictions |
| `src/lib/plan` | training plans: goals, how the weeks grow, sessions, strength training, advice, changes on the way |
| `src/lib/store`, `src/lib/sync` | local database, GitHub training log |
| `src/lib/strava` | the connection to Strava, switched off for now ([backlog](BACKLOG.md)) |
| `src/ui` | screens, charts, the velodrome |
| `src/native`, `android` | what the Android app does differently, and its shell ([Capacitor](https://capacitorjs.com)) |
| `tests/e2e/fake-bluetooth.js` | the simulated KICKR, heart rate strap and COROS watch for browsers |
| `tests/android/kickr.py` | the same as real Bluetooth devices, for the Android emulator |

The trainer is controlled through the standard Fitness Machine Service (FTMS): request control, start, then a target power whenever it changes. No Wahoo-specific commands are used, so other FTMS trainers should work too.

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

Android only accepts an update that is signed with the same key as the installed version. The workflow made that key once and keeps it in a draft release named `signing-key`, which only people with write access to this repository can see. Don't delete it.
