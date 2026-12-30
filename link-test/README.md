# Voltra Link Test

A small iPad and iPhone app that answers one question: can this device hold two Voltra units over
Bluetooth for an hour, and what happens when it is interrupted?

**It cannot set, start or stop a load, and it cannot tell whether a load is on. Look at the unit,
and use the unit's own controls.**

## What it can send

| When                           | What passes                                                         |
| ------------------------------ | ------------------------------------------------------------------- |
| While connecting               | The SDK's own connection messages                                   |
| Once connected                 | One request for the unit's state every 15 seconds, and nothing else |
| Disconnecting, or disconnected | Nothing                                                             |

- The lock is in `src/link/write-lock.ts`. A refused write is logged and shown on the screen.
- The app never connects or reconnects without a tap.
- The log holds times, unit A or B, event names, counts and gaps. It holds no unit names or
  addresses.

## Build it

You need:

- a Mac with Xcode 26.4 or later, opened once so it can finish installing
- Node 24 (22.13 or later also works) and CocoaPods (`brew install cocoapods`)
- an Apple account; a free one is enough
- a USB cable, and an iPad or iPhone on version 16.4 or later

**1. Prepare the project**

```bash
cd link-test
npm ci
npx expo prebuild --platform ios
open ios/*.xcworkspace
```

**2. Sign it.** In Xcode, select the project, then the app target, then **Signing & Capabilities**.
Turn on **Automatically manage signing** and choose your Personal Team.

- If Xcode says the bundle identifier is taken, add a few letters to the end of it there.
- If Xcode refuses the Bluetooth background mode, remove that mode there and write it down. The app
  switch, lock and call steps then only show what happens without it.

**3. Prepare the device.** Connect the cable, unlock the device and tap **Trust**. Then turn on
**Settings > Privacy & Security > Developer Mode** and restart it.

**4. Install the Release build**

```bash
npx expo run:ios --device --configuration Release
```

Pick the iPad first. Repeat steps 3 and 4 for the iPhone later.

**5. First open.** If the device says the developer is not trusted, go to **Settings > General > VPN
& Device Management** and trust your account. Unplug the cable, open the app and allow Bluetooth when
you tap Scan.

- With a free account the app stops opening after 7 days. Run step 4 again.
- Do not run `prebuild --clean`: it removes your signing choice.
- The app needs a real device. The simulator has no Bluetooth.

**If the build fails inside `react-native-ble-plx`,** stop and report the first error. That library
has not been built with this React Native version by us.

## Test it

Do the whole list on the iPad, then again on the iPhone. Allow about two hours for each.

**Stop at once** if a cable pulls, or a unit shows a load you did not turn on. Turn it off on the
unit and write down the step.

### Set up

- [ ] Nothing is attached to either cable, and both units show their load off.
- [ ] Every other app and computer that uses the units is closed, including the Mac server.
- [ ] Write down the device, its system version, and each unit's firmware and weight setting.
- [ ] Open the app. **Pass:** it connects to nothing.

### Two at once

- [ ] Tap **Scan**. **Pass:** both units appear.
- [ ] Connect the first unit, and accept on the unit if it asks. It becomes unit A. **Pass:**
      connected, cable slack, weight setting unchanged.
- [ ] Connect the second unit. It becomes unit B. **Pass:** both stay connected for one minute, and
      both settings are unchanged. Try up to three times. After three failures, stop: the answer for
      this device is no.
- [ ] Disconnect A. **Pass:** B stays connected. Connect A again.
- [ ] Try to connect the Mac to unit A while this app holds it. **Pass:** one of them is refused.
      Write down which, then quit the Mac server again.

### One hour

- [ ] Tap **Start 60-minute run**. Leave **Keep screen awake** on and the app in front.
- [ ] **Pass:** no disconnects, and no gap over 30 seconds on either unit.
- [ ] Look at both units. **Pass:** settings unchanged, cables slack.

### Interruptions

Reconnect both units first if needed, and tap **Mark event** before each one. After each, the same
pass applies: both still connected, and no gap over 30 seconds in the log.

- [ ] Open another app for 10 seconds, then for 2 minutes.
- [ ] Turn **Keep screen awake** off. Lock the device for 10 seconds, then for 5 minutes.
- [ ] Take a one-minute call. Use FaceTime on the iPad. Then decline a call.

### Losing the link

- [ ] Turn Bluetooth off in **Settings** (not Control Center), wait a minute, turn it on. **Pass:**
      the app says disconnected within 30 seconds and does not reconnect.
- [ ] Connect both by tapping. Walk away until one drops, wait a minute and walk back. **Pass:** the
      same. Write down roughly how far you got.
- [ ] Connect both by tapping. **Pass:** each connects within 30 seconds, settings unchanged.
- [ ] Swipe the app away with both connected, then open it. **Pass:** it connects to nothing, and
      both connect again by tapping.

### Listening, 20 lb on one unit

Do this only if two at once, the hour and the Bluetooth off step all passed.

- [ ] Connect one unit and tap **Count readings**.
- [ ] Set 20 lb and turn the load on **by hand, on the unit**.
- [ ] Do five easy reps, then turn the load off **on the unit**.
- [ ] Tap **Stop counting**. **Pass:** the count rose throughout the reps. Write down the count and
      the largest gap.

**If the count stays at 0, stop this step and report it.** Units may only send readings after an app
starts a set, and this app must not do that. We do not know yet; this step finds out.

### Finish

- [ ] Disconnect both and check each unit's screen. **Pass:** settings match what you wrote down.
- [ ] Tap **Export log** and save it somewhere private. Do not add it to this repository: it is
      public.

The log is kept when the app closes and grows with each test. Deleting the app clears it.

## Work on it

```bash
npm test && npm run typecheck && npm run lint && npm run format:check && npm run bundle
```

These run on any computer, with the SDK's mock unit. None of them builds the native app or uses
Bluetooth.
