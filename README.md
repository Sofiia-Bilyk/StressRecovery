# BaseLine

BaseLine is a browser-local research workspace for designing stress and recovery experiments, importing physiological recordings, and comparing responses within participants.

## Run locally

Use Node.js 24 and npm. Run `npm ci`, then `npm run dev` for development. For the production build, run `npm run build` followed by `npm start`. Open http://127.0.0.1:4173 in the same browser profile each time. The static server binds only to loopback. Set PORT before starting to change the port.

Browser data belongs to the exact origin. Development and production addresses have separate IndexedDB stores. Use **Manage → Back up study** and **Study Library → Import Dataset** to transfer a copy. Do not place personal study files under public/ or dist/. The JSON backup is unencrypted. Keep copies private and apply your study retention policy.

## Phone camera

For PulseLab V2 experiments on a shared HTTPS deployment, choose **Use phone camera** during calibration. Scan the one-time QR on the same Wi-Fi. The phone processes video locally and sends derived measurements to the laptop. Read the [pairing, signaling privacy and validation guide](docs/phone-companion.md) before use.

## Vercel and online sessions

Deploy the repository root using the included vercel.json. The Vite build verifies all five [Roy & Nuamah PhysioNet example files](https://physionet.org/content/neuro-stress-resilience-hci/1.0.0/) against published checksums and copies them to dist. Keep [attribution and ODbL notice](public/examples/physionet/ATTRIBUTION.txt) with the data. Run `npm run prepare:example` only to replace missing or damaged originals.

On hosts other than localhost, 127.0.0.1 and [::1], new Virtual Lab studies, participant records, session responses and recordings live in page memory only. Use View temporary dashboard after debriefing. Reload between participants. A refresh discards the page's lab data. Earlier saved data, non-lab imports, example data, browser preferences and explicit downloads are unaffected. Run `npm run check:hosted` after building to exercise a simulated HTTPS origin with an isolated Chrome profile.

## Research workflow

1. Create a draft in Virtual Lab, or import a header CSV with elapsed time and numeric measurements. Multiple files in one import represent one session. Match participant codes and measurement names across imports into an existing study.
2. Define non-overlapping phases with elapsed times in seconds. Use the same positive cycle number for paired stress and recovery phases. Give interventions consistent names.
3. Inspect session quality in Overview and individual channels in Signal Analysis. Filter settings affect only the current view and processed export. Recovery Analysis uses stored data.
4. Compare conditions across participants in Comparisons. Each participant contributes a single mean for each condition. Review missingness, order effects, independence, normality and sphericity before using exploratory statistics.
5. Export session CSV or JSON, chart PNGs and comparison statistics. Backups capture the complete study including stored sessions, signals and protocol history.

See the in-app Documentation page and [webcam validation protocol](docs/webcam-validation.md). Webcam estimates are experimental. Hardware agreement and research validity require independent data. The application does not provide medical advice.

## Verification

- `npm test` runs numerical, import, validation, recovery and protocol tests.
- `npm run lint` and `npm run build` check source and build the release.
- `npm run check:lab` runs a disposable Chrome session with accelerated experiment timers, fake camera input and synthetic pulse tests against Vite development modules.
- `npm run check:research` runs the built application in a disposable browser. Run after building. Supply a local URL to exercise an existing deployment. Set LAB_BROWSER to msedge for Edge.
- `npm run verify:recordings` checks sample counts and timestamps against the online example files.

Public deployment requires a separate hosting decision, HTTPS and review of privacy, participant consent, model licensing and dataset permissions.
