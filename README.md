# TIDE · Old Leigh

Tide times, heights and seaside conditions for Old Leigh, Leigh-on-Sea, as a web app
you can add to your Home Screen.

**Live site:** https://peppa-cmd.github.io/TIDE/ (once GitHub Pages is switched on, see below)

## What it does

- A live Old Leigh scene: the sky follows the sun, and the water and boats rise and fall with the tide.
- Current height, rising/falling rate, next high and low water.
- Plan any of the next 7 days: drag the chart or slider, or press **Play the day**.
- **Water at Old Leigh:** pick a height (paddle, swim, creek wet) and see when the tide is above it.
- Weather, wind, sea temperature, waves, sunrise/sunset, moon phase and springs/neaps.
- The week ahead at a glance, plus an estuary map.
- Save plans on your device, add them to your calendar, or share a link that opens at that exact time.
- Works offline from the last saved data, and installs to the Home Screen with its own icon.

## Where the tide data comes from

Official **ADMIRALTY** high/low predictions for Southend-on-Sea (station 0110), the reference port
for Leigh. A GitHub Action fetches them every four hours using a **repository secret**, then
publishes them as `tides.json` next to the app. The key never goes into the code or the website.

If that file is missing or out of date, the app falls back to Open-Meteo's sea-level model and
says so on screen. That model is rough: times can be out by 30 minutes or more.

## One-time setup (repo owner)

1. **Add the key as a secret:** Settings → Secrets and variables → Actions → *New repository secret*.
   Name it `ADMIRALTY_KEY` and paste your ADMIRALTY Discovery subscription key as the value.
   Never commit the key to the repository.
2. **Turn on Pages:** Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. **Merge to `main`.** The *Publish TIDE* workflow deploys on every push to `main`, every four
   hours, and whenever you run it by hand from the Actions tab.

GitHub pauses scheduled workflows in repositories with no activity for 60 days. If the status
line in the app starts saying it's using the model, re-enable the workflow in the Actions tab.

## Files

| File | Purpose |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | The app (no build step, no frameworks) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and Home Screen icon |
| `vendor/leaflet/` | Leaflet 1.9.4 map library (BSD-2-Clause) |
| `scripts/fetch_tides.py` | Fetches ADMIRALTY predictions in CI |
| `.github/workflows/pages.yml` | Builds and deploys to GitHub Pages |

To try it locally, run `python3 -m http.server` and open http://localhost:8000. Without a
`tides.json` the app uses the fallback model.

## Not for navigation

Predictions are estimates. Wind and air pressure change real tide levels. Use this for planning
a day by the sea, not for navigation or safety decisions.

Contains ADMIRALTY® tidal data: © Crown Copyright and database right.
Weather and sea data: Open-Meteo. Map © OpenStreetMap contributors.
