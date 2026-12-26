# Derny

Runs your own workouts on a Wahoo KICKR over Bluetooth, plans your training for a goal like an Ironman, and keeps track of your rides and your health.

A derny is the little motorbike that paces riders around a velodrome. Here the workout is the lap: every step is a block on the track, its height is the power, its colour is the zone, and the infield turns the colour of what you are doing right now.

![Home screen on a laptop, with sample data](docs/home.png)

<img src="docs/ride.png" width="300" alt="Riding an interval on a phone">

**[Download for Android](https://github.com/Klatsch187/Derny/releases/latest/download/Derny.apk)** or **[open it in the browser](https://klatsch187.github.io/Derny/)**

**Status:** tested with a simulated KICKR, also on emulators with Android 15, 16 and 17 over Android's own Bluetooth. Not yet with a real KICKR.

## What it does

- Plans your weeks for a goal: a triathlon from sprint to Ironman, a long ride, a higher FTP or getting fit ([more](#training-plans))
- Controls the trainer's resistance (ERG mode) from workouts you write in a few lines of text
- Imports `.zwo`, `.erg` and `.mrc` files, exports `.zwo`
- Shows time, power, target, cadence and heart rate large enough to read from the saddle
- Waits for your first pedal stroke, pauses when you stop, eases back in when you go on
- Reconnects by itself, and picks up a ride after a crash or an empty battery
- Records every second and exports `.fit` (Garmin, intervals.icu and others) and `.csv`
- Works out load, zones, best efforts, heart rate drift and recovery, fitness and form
- Measures HRV and resting heart rate in a two-minute morning check, and tracks weight and sleep
- Has a ramp test and a 20-minute test that suggest your FTP
- Sends your rides to Strava, and lets you tick off your plan with what you recorded there ([more](#strava))
- Works offline, and can commit every ride to a private GitHub repository

The Android app also finds your KICKR and strap again by itself, keeps riding while you use other apps, and can shrink to a small window on top of them.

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

1. Set your FTP, weight and maximum heart rate. If you don't know your FTP, ride the "FTP ramp test" workout.
2. Close Zwift, the Wahoo app and anything else that may hold the trainer.
3. Turn the pedals so the KICKR wakes up, pick a workout, press "Ride this" and then "Connect". Choose the KICKR in the list.
4. Connect a heart rate strap the same way, if you have one.
5. Press "Start" and pedal.

The screen stays on by itself. In the Android app you can switch to other apps during the ride: Derny shrinks to a small window, and goes on even if you close that. In a browser, keep Derny in front.

On a laptop you can put the numbers in a small window too, and use the keyboard: space pauses, left and right change the step, up and down the intensity.

There is a demo trainer on the start screen if you want to look around without a bike.

## Training plans

![Week 12 of an Ironman plan on a laptop, with sample data](docs/plan.png)

Open "Plan" and pick a goal. Derny asks for the date, the time you have on each day of the week and what you trained lately. Then it

- says honestly whether that fits, and what would help if it doesn't: more time, a later date or a smaller goal,
- recommends one of three plans (steady, easy or hard, short and sharp) and shows the season, the first week and the biggest one before you decide,
- puts every ride, run, swim and strength session on a day, with the reason for it.

Today's ride waits on the start screen and is ticked off when you have ridden it. Swims, runs, strength and rides outside you tick off yourself; they count towards your fitness as well. You can move a session, make it easier or leave it out. If you miss a lot, Derny offers to plan the rest again from where you are. When your morning check says you are tired, it offers an easy day instead of a hard one. A calendar file puts the plan into any calendar app.

The rules, in short: hours grow by about a tenth a week, every fourth week is lighter, 80 to 90 percent of the time is easy in most plans, the long run never grows by more than a tenth, and the hours come down by about half before the event. "How Derny plans" in the app explains them and links the studies behind them. [`tests/unit/plan.test.ts`](tests/unit/plan.test.ts) checks them for hundreds of made-up riders.

A plan is no substitute for a doctor. See one first if you have a heart, kidney or metabolic condition, or get chest pain, dizziness or unusual shortness of breath when you train.

## Strava

Once Derny is connected to Strava, every ride of five minutes or more goes there when you save it. What you recorded with Strava in the last seven days shows up under "Plan" and "History", where one tap ticks off the run, the swim or the outdoor ride it belongs to.

Strava only lets registered apps in, and a registration comes with a secret that can't be part of public code. So you register an app of your own. Since June 2026 [Strava lets only subscribers do that](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428).

1. Create an API app at [strava.com/settings/api](https://www.strava.com/settings/api). As "Authorization Callback Domain" enter `klatsch187.github.io` (or `localhost` if you run Derny from the source). The rest is up to you.
2. Copy its Client ID and Client Secret into Derny, under Settings > Strava.
3. Press "Connect with Strava" and allow what Derny asks for: adding activities, and seeing yours, also the private ones.

Do this only on the device you ride with. Strava keeps changing the keys, and a second device can end the connection of the first.

Without a subscription you can still put single rides on Strava. Open a ride and press "Send to Strava": Derny saves the file and leads you to Strava's upload page, which is free.

Strava's rules let an app keep what it reads for seven days at most. Derny shows it but doesn't store it. What stays is what you confirm yourself: sport, day, minutes and how hard it was.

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
- **Strava** (Settings): your rides, as `.fit` files. The keys stay on your device and are neither in the training log nor in the backup.
- **Backup file** (Settings): everything in one file.

Uninstalling the app or clearing the browser's site data deletes your rides, so use the training log or the backup file. The app, the website and `localhost` each keep their own data. Both ways move it from one to the other.

The Android app leaves its data out of Google's cloud backup. Once a day it asks GitHub whether there is a new version.

## How the numbers are made

| Number | How |
| --- | --- |
| Load | 100 is one hour at FTP, from normalized power. For everything off the trainer an estimate from time and effort |
| Fitness, fatigue, form | average daily load over 42 and 7 days, and the difference |
| HRV | RMSSD of the beat-to-beat intervals, after removing missed and extra beats |
| Drift | change of power per heartbeat from the first to the second half |
| VO2 max | from the best five minutes and your weight, formula by Sitko and others (2021) |
| FTP from tests | 75 percent of the best minute (ramp), 95 percent of the best 20 minutes |
| Distance | what the power would give you on a flat road |

They are for training, not for diagnosis.

## If the trainer won't connect

- **It isn't in the list.** Turn the pedals and stay within a few metres. On Android, allow "Nearby devices" for Derny (or Chrome) in the settings. On a Mac, allow Chrome under Privacy & Security > Bluetooth.
- **"Another app is controlling the trainer."** Only one app can control it. Close the others completely.
- **A pairing request appears.** Accept it, then connect again.
- **Heart rate:** straps connect directly. A strap that is paired with the KICKR in the Wahoo app (KICKR Bridge) is picked up from the trainer.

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
| `src/lib/plan` | training plans: goals, how the weeks grow, sessions, advice, changes on the way |
| `src/lib/store`, `src/lib/sync` | local database, GitHub training log |
| `src/lib/strava` | Strava's API, the connection to it, what goes there and what comes back |
| `src/ui` | screens, charts, the velodrome |
| `src/native`, `android` | what the Android app does differently, and its shell ([Capacitor](https://capacitorjs.com)) |
| `tests/e2e/fake-bluetooth.js` | the simulated KICKR and heart rate strap for browsers |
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
