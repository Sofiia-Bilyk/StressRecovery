# BaseLine

BaseLine is a browser-local research workspace for designing stress and recovery experiments, importing physiological recordings, and comparing responses within participants.

## Run locally

Use Node.js 24 and npm. Run `npm ci`, then `npm run dev` for development. For the production build, run `npm run build` followed by `npm start`. Open http://127.0.0.1:4173 in the same browser profile each time. The static server binds only to loopback. Set PORT before starting to change the port.

Browser data belongs to the exact origin. Development and production addresses have separate IndexedDB stores. Use **Manage → Back up study** and **Study Library → Import Dataset** to transfer a copy. Do not place personal study files under public/ or dist/. The JSON backup is unencrypted. Keep copies private and apply your study retention policy.

## Phone camera

For PulseLab V2 experiments on a shared HTTPS deployment, choose **Use phone camera** during calibration. Scan the one-time QR on the same Wi-Fi. The phone processes video locally and sends derived measurements to the laptop. Read the [pairing, signaling privacy and validation guide](docs/phone-companion.md) before use.

## Vercel and online sessions

Deploy the repository root using the included vercel.json. The Vite build verifies all five [Roy & Nuamah PhysioNet example files](https://physionet.org/content/neuro-stress-resilience-hci/1.0.0/) against published checksums and copies them to dist. Keep [attribution and ODbL notice](public/examples/physionet/ATTRIBUTION.txt) with the data. Run `npm run prepare:example` only to replace missing or damaged originals.

Virtual Lab studies, participant records, session responses and recordings are saved in the browser's IndexedDB on every host, including the Vercel deployment. They stay in the Study Library after a reload or restart until deleted there. Data is per browser and per site address: another browser, device or private window starts empty, and clearing site data deletes it. Export a study backup to keep a copy or move it. Anyone using the same browser profile can open saved studies. Run `npm run check:hosted` after building to exercise a simulated HTTPS origin with an isolated Chrome profile.

## Stress tasks and interventions

Stress tasks: mental arithmetic, color-word (Stroop, keys 1–4), working memory n-back (1-, 2- or 3-back by difficulty, space bar), serial subtraction aloud (TSST-style, hands still, restart prompts every 15–30 s) and speech preparation (silent, hands still). Arithmetic, color-word and n-back record accuracy and reaction time. The two hands-free tasks record prompt and topic events only, and suit forearm EMG or webcam measures where hand movement would add artifacts. Speaking still moves the face.

Interventions: passive rest, guided breathing, box breathing, progressive muscle relaxation, body scan and a calm nature scene. Relaxation and body scan steps are recorded as cue events, so tense and release periods can be aligned with EMG. Every task is a stress phase and every intervention a recovery phase, so any task–intervention pair forms a cycle for Recovery Analysis. Counterbalanced and randomized orders reverse the intervention sequence only.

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

## Meta Neural Band in Virtual Lab (experimental, Windows)

1. Keep the NeuralBand project beside StressRecovery and Anaconda under your Windows profile. Complete the reader's one-time hardware setup and enrollment before live use. Check its START_HERE.txt for radio compatibility. Use the built-in keyboard and trackpad because Bluetooth accessories will disconnect during live capture.
2. Run npm run dev on localhost:5173, or npm run build followed by npm start on 127.0.0.1:4173. Close any standalone reader. In Virtual Lab > Researcher setup select Muscle activity (EMG), name and save the draft, then run the session.
3. After consent, choose Connect Neural Band. Allow local network access if prompted. The companion requires the updated NeuralBand reader with radio_handoff.py and radio_guard.ps1. Confirm the Windows prompt to let it switch Windows Bluetooth off, wait for audio drivers to release the Intel adapter, and temporarily close Samsung Find if running. The guard restores the original switch state and relaunches the client on exit. Tracking and Bluetooth accessories may be interrupted. For a hardware-free test choose Preview simulated signals. Disconnect the preview before switching to live capture. Synthetic values cannot start a research recording.
4. Confirm the eight values update, compare rest with a brief hand contraction, and continue. A connection alone does not establish electrode contact. Skip or disconnect during setup if needed. BaseLine stops the helper on withdrawal or completion. If the tab disappears, the helper requests shutdown after eight seconds without a poll. Radio cleanup can take additional time.
5. Save the session to reopen the chart, inspect recovery and export the EMG CSV. Direct mode holds raw samples in memory only. The reader continues acquiring during a pause but paused windows are excluded from BaseLine. Hosted results are saved in the browser like local ones.

Hosted use requires deploying the updated site to https://stress-recovery.vercel.app and running Enable-Hosted-NeuralBand.cmd once per Windows account. This registers the baseline-neuralband URL scheme under HKCU Software/Classes using a fixed Python helper path. Only install from a trusted checkout. Moving the folder breaks registration. Allow browser prompts to launch and access the local helper. No startup task or persistent service is installed. Browser policies can block this flow. Local BaseLine works without URL registration.

The helper listens only on 127.0.0.1:4789, checks the initiating origin and reserves each session for one random browser token. Launch alone cannot activate the radio. Only an authorized connect request starts live capture. The desktop Start-NeuralBand.cmd is a separate legacy diagnostic tool that writes files and occupies the same port. Leave it closed during direct use.

BaseLine receives centered RMS (square root of mean squared deviation from the window mean) per channel in unsigned ADC count units, not calibrated microvolts. Windows contain 16 contiguous batches of 16 samples at nominal 2048 Hz. Flat or clipped channels are blank. Overview and recovery analysis use the arithmetic mean of all eight RMS values only where all are present. No interpolation or physiological quality guarantee. Interpret movement and typing separately from stress.

The reader estimates the start from first batch receipt minus 15 sample periods and the end from final batch receipt. Device timestamps and sequence are checked for continuity. Browser polling uses a low round-trip midpoint estimate between monotonic clocks. Windows overlapping a pause or phase transition are excluded based on those estimates. Radio buffering, scheduling, dropped packets and polling at session end can shift timing or lose windows. Validate against a synchronized reference and separately collect synchronized reference recordings before research use. The BaseLine CSV contains window end times in active milliseconds, phase, mean and eight channel summaries.

Verification: npm test, node scripts/checkBand.mjs (real background helper preview and mocked live transport in an isolated Chrome profile), and Anaconda python -B scripts/check_band.py (sibling reader demo, temporary files, no radio). These do not verify live hardware.
