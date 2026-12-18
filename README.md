# Commute

Your "Commute" iPhone Shortcut as a real app. Built with Expo so it can be built in the cloud and sent to TestFlight from a Windows PC, without a Mac.

## What it does

- **Home:** suggests the trip that makes sense from where you are. At home it suggests School, and at school it suggests Home. It shows the drive time and has tiles for your other places, plus **Add place**.
- **Trip:** runs the same steps as the Shortcut:
  1. Checks where you are.
  2. If you're within 1 mi of the right starting place, opens Messages with "I am going to school" (or "I am leaving school") already filled in for Mom & Dad. iOS doesn't let any app send a text by itself, so you tap **Send**.
  3. Opens your music link.
  4. Opens directions in **Waze** (or Apple Maps). If music opened first, directions open as soon as you switch back to Commute.

  It also shows an Apple Maps traffic map with your route and the drive time.
- **Setup:** places (with their own text and "only when leaving from" rule), phone numbers, the 1-mile radius, Waze or Apple Maps, the music link and the traffic group link.
- **Alerts on your route:** a placeholder card for later. For now it just links to the Facebook group.

## What you need

| | |
|---|---|
| Windows PC with **Node.js LTS** | Get it from nodejs.org |
| **Apple Developer Program** | $99/yr. TestFlight requires it; a free Apple ID can't upload. |
| **Expo account** | Free, at expo.dev |
| **TestFlight** app on your iPhone | Free, from the App Store |

## 1. Make the project (one time)

In PowerShell, inside the folder that holds this `commute` folder:

```powershell
npx create-expo-app@latest commute-app --template blank-typescript
```

Copy **everything in this `commute` folder** into the new `commute-app` folder, replacing files when asked: `App.tsx`, `app.json`, `eas.json`, `src`, `modules`, `assets/icon.png` and this README. Then:

```powershell
cd commute-app
npx expo install expo-location expo-sms expo-updates expo-status-bar react-native-maps @react-native-async-storage/async-storage react-native-safe-area-context @expo/vector-icons
```

`npx expo install` picks the versions that match your Expo SDK, so nothing is pinned here.

## 2. Make it yours

Open `app.json` and change `com.CHANGEME.commute` to something unique, like `com.yourname.commute`. Apple needs a unique ID.

## 3. Try it on your phone right now (free, optional)

```powershell
npx expo start
```

Scan the QR code with your iPhone camera to open it in **Expo Go**. Everything works there except the **drive times and route line**. Those use a small piece of Apple Maps code in `modules/commute-route` that only exists in your own build.

## 4. Connect to Expo (one time)

```powershell
npm install -g eas-cli
eas login
eas init
eas update:configure
```

`eas init` links the project to your Expo account. `eas update:configure` turns on over-the-air updates (step 6).

## 5. Build and send to TestFlight

```powershell
eas build --platform ios --profile production --auto-submit
```

The first time, EAS asks you to sign in to your Apple Developer account. Let it create the certificates and the App Store Connect app for you (answer **Yes**). The build runs on Expo's Macs and takes about 15–30 minutes. Then it uploads to TestFlight.

After Apple finishes processing (usually 5–15 min):

1. Go to **appstoreconnect.apple.com → Apps → Commute → TestFlight**.
2. Add yourself under **Internal Testing**.
3. Open the **TestFlight** app on your iPhone and install Commute.

Run step 5 again only when you add or change **native** things: a new `npx expo install` package, `app.json` permissions, or the Swift code in `modules/`. Each run uses one of your free EAS builds for the month.

## 6. Push updates without rebuilding

For changes to screens, text, colors or logic (anything in `App.tsx` or `src/`):

```powershell
eas update --channel production --message "Tweak home screen"
```

The TestFlight app downloads the update the next time it opens, and shows it on the launch after that. Close and reopen the app twice to see it.

Updates only reach builds with the same app `version` in `app.json`. If you change `version`, do a new build (step 5).

## Project layout

```
App.tsx                      screen switching
src/screens/HomeScreen.tsx   "Where to?"
src/screens/TripScreen.tsx   map + check-in steps
src/screens/SetupScreen.tsx  settings
src/screens/PlaceEditor.tsx  add / edit a place
src/actions.ts               texting, music, Waze / Apple Maps links
src/geo.ts                   location, distance, address lookup
src/storage.tsx              saved settings (starts with your Shortcut's setup)
modules/commute-route/       Apple Maps drive time (Swift)
```

## Good to know

- **Music:** paste a Spotify playlist link in Setup. Free Spotify keeps playing in the background with Waze open; YouTube without Premium doesn't. Commute has to hand you over to the music app, so you come back to Commute once and Waze opens. To skip that hop, turn music off and use Waze's built-in Spotify player.
- **Addresses:** Home starts as "Taconic Center Ln, NY". Put your full address in Setup → Home so the 1-mile check is accurate.
- **Phone numbers:** add Mom's and Dad's numbers in Setup before your first trip.
