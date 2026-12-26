# Backlog

## Connect to Strava

Rides go to Strava by themselves, and runs, swims and rides recorded there tick off the training plan.

**State:** finished and tested against a simulated Strava, never with a real account. Switched off since version 1.3.0. Version 1.2.0 has it switched on.

**Why it waits:** Strava only lets registered apps in, and a registration comes with a secret that can't be part of public code. So every rider has to register an app of their own, and since June 2026 [Strava lets only paying members do that](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428).

**To bring it back:**

1. Set `STRAVA_CONNECTION` in [`src/lib/features.ts`](src/lib/features.ts) to `true`. The settings, the suggestions under "Plan" and "History", and all tests for them are there again.
2. With a membership, create an API app at [strava.com/settings/api](https://www.strava.com/settings/api). As "Authorization Callback Domain" enter `klatsch187.github.io`, or `localhost` when running Derny from the source.
3. Enter its Client ID and Client Secret in Derny under Settings > Strava, on the device used for riding. A second device can end the connection of the first, because Strava keeps changing the keys.
4. Try it with a real ride, then describe it in the README.

Strava's [rules](https://www.strava.com/legal/api_policy) let an app keep what it reads for seven days at most. That's why Derny shows what it finds there without storing it.
