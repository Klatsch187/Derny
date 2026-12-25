# Derny

Runs your own workouts on a Wahoo KICKR over Bluetooth, and keeps track of your rides and your health.

A derny is the little motorbike that paces riders around a velodrome. Here the workout is the lap: every step is a block on the track, its height is the power, its colour is the zone, and the infield turns the colour of what you are doing right now.

![Home screen on a laptop, with sample data](docs/home.png)

<img src="docs/ride.png" width="300" alt="Riding an interval on a phone">

**Status:** everything is tested against a simulated KICKR that speaks the same Bluetooth protocol, not yet against a real one.

## What it does

- Controls the trainer's resistance (ERG mode) from workouts you write in a few lines of text
- Imports `.zwo`, `.erg` and `.mrc` files, exports `.zwo`
- Shows time, power, target, cadence and heart rate large enough to read from the saddle
- Waits for your first pedal stroke, pauses when you stop, eases back in when you go on
- Reconnects by itself, and picks up a ride after a crash or an empty battery
- Records every second and exports `.fit` (Strava, Garmin, intervals.icu) and `.csv`
- Works out load, zones, best efforts, heart rate drift and recovery, fitness and form
- Measures HRV and resting heart rate in a two-minute morning check, and tracks weight and sleep
- Has a ramp test and a 20-minute test that suggest your FTP
- Works offline, and can commit every ride to a private GitHub repository

## Run it

Derny is a web app. It needs a browser with Web Bluetooth:

- **Android:** Chrome
- **Windows, macOS:** Chrome or Edge
- **Linux:** Chrome, after switching on `chrome://flags/#enable-experimental-web-platform-features`
- **iPhone, iPad:** the usual browsers can't do it. The free [Bluefy](https://apps.apple.com/app/id1492822055) browser should, but nobody has tried it with Derny yet.

### On a laptop

```sh
npm install
npm start
```

This opens `http://localhost:4173`. Bluetooth works there, because browsers trust localhost.

### On an Android phone, over USB

No publishing needed. With USB debugging switched on:

```sh
npm start
adb reverse tcp:4173 tcp:4173
```

Open `http://localhost:4173` in Chrome on the phone and choose "Add to Home screen" in its menu. After the first visit the app is stored on the phone and also opens without the laptop.

### On the web

Bluetooth needs `https`, which GitHub Pages provides. Switch it on under Settings > Pages with "GitHub Actions" as the source; from then on every push to `main` is tested and published. With a free GitHub account the repository has to be public for this. Only the code is published, your rides are not in this repository.

## Your first ride

1. Set your FTP, weight and maximum heart rate. If you don't know your FTP, ride the "FTP ramp test" workout.
2. Close Zwift, the Wahoo app and anything else that may hold the trainer.
3. Turn the pedals so the KICKR wakes up, pick a workout, press "Ride this" and then "Connect". Your browser shows a list; choose the KICKR.
4. Connect a heart rate strap the same way, if you have one.
5. Press "Start" and pedal.

Keep the app in front while riding. The screen stays on by itself. On a laptop you can put the numbers in a small window on top of other apps, and use the keyboard: space pauses, left and right change the step, up and down the intensity.

There is a demo trainer on the start screen if you want to look around without a bike.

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

In your browser, on your device. Nothing is sent anywhere unless you set up one of these:

- **Training log on GitHub** (Settings): one commit per ride in a repository of your own, and the way to share data between phone and laptop. Derny refuses public repositories, because rides contain health data. It needs a fine-grained token that can only read and write the contents of that one repository. The token is stored in your browser.
- **Backup file** (Settings): everything in one file.

Clearing the browser's site data deletes your rides, so use one of the two. The data also belongs to the address: `localhost:4173` and a published version don't share it. Both ways move it from one to the other.

## How the numbers are made

| Number | How |
| --- | --- |
| Load | 100 is one hour at FTP, from normalized power |
| Fitness, fatigue, form | average daily load over 42 and 7 days, and the difference |
| HRV | RMSSD of the beat-to-beat intervals, after removing missed and extra beats |
| Drift | change of power per heartbeat from the first to the second half |
| VO2 max | from the best five minutes and your weight, formula by Sitko and others (2021) |
| FTP from tests | 75 percent of the best minute (ramp), 95 percent of the best 20 minutes |
| Distance | what the power would give you on a flat road |

They are for training, not for diagnosis.

## If the trainer won't connect

- **It isn't in the list.** Turn the pedals and stay within a few metres. On Android, allow Chrome to use "Nearby devices". On a Mac, allow Chrome under Privacy & Security > Bluetooth.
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
| `src/lib/store`, `src/lib/sync` | local database, GitHub training log |
| `src/ui` | screens, charts, the velodrome |
| `tests/e2e/fake-bluetooth.js` | the simulated KICKR and heart rate strap |

The trainer is controlled through the standard Fitness Machine Service (FTMS): request control, start, then a target power whenever it changes. No Wahoo-specific commands are used, so other FTMS trainers should work too.
