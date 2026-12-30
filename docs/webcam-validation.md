# BaseLine webcam validation

## Scope

This is an experimental optical estimate of pulse rate. Real-world measurement accuracy has not been established. The camera does not measure ECG, HRV, psychological stress or electrodermal activity. Avoid using the output to make health decisions.

Select Estimated heart rate in a research draft. Retain a calibration phase before baseline. After consent and practice, the participant can enable the camera or continue without it. Use HTTPS or localhost. Calibration is a readiness check outside recorded session time. It continues until the participant starts or skips. The demo remains camera-free.

## PulseLab V2 integration

In Virtual Lab → Researcher setup, select Estimated heart rate and choose PulseLab V2 or Legacy POS. Save the draft. V2 is the default for drafts without a selection. Choose Legacy explicitly to repeat an older protocol. Existing recordings retain their original values. A separate camera consent follows experiment consent. The participant can skip the webcam or start after 15 seconds with a weak signal. The countdown and the fraction of usable calibration data describe different things. Neither changes the acceptance criteria.

### Architecture and timing

The source is [PulseLab commit bb0de28](https://github.com/Sofiia-Bilyk/Physiological-Signals-Detection/tree/bb0de28687f5a032957fc96e98cd39d24b7c88e7). BaseLine owns the camera, consent, active experiment clock, storage and export. This avoids running a second session clock or opening a second camera. The standalone app's session UI, replay logging and storage are omitted. The TypeScript modules in src/webcam/v2/engine have no React dependency. The tracking adapter receives the local Face Landmarker used by BaseLine. Each of three tracked regions supplies six skin patches. The preview outlines the three parent regions. The worker uses patch weights, timing, motion and lighting checks, regression and POS, CHROM, GREEN, LGI, PCA and ICA fusion. No images are sent to a server.

### Spectral fusion and camera control

Fusion mode no longer requires each of the 18 region and method candidates to pass its own periodicity, prominence and concentration gates before a vote. Each candidate adds its normalized spectrum, weighted by how concentrated it is, so a noisy region fades out instead of vetoing the window. Candidates flagged for motion or lighting artifacts or implausible amplitude contribute nothing. A soft prior around the last accepted rate (Gaussian, 12 bpm) breaks ties between similar peaks. It never supplies a value on its own. A window is accepted when the fused spectrum holds at least -3 dB within 6 bpm of the peak, at least half of the weighted evidence agrees, all three regions agree (two when the fused SNR is at least -1 dB), and SQI is at least 40. SQI still multiplies spectrum, agreement, timing, coverage, motion and lighting factors, so strong lighting changes still reject a window. Single-method modes keep the original gates.

The camera is requested at 1280 x 720 and sampled at up to 1280 px, which averages about four times more pixels per skin patch than 640 px. The tracker falls back to 640 px if sampling averages over 22 ms per frame. About 2.5 seconds after opening, exposure, white balance and focus are fixed at their current values where the browser reports them as adjustable, and calibration restarts. Controls without a readable value stay automatic. The fingertip mode applies the same lock 2 seconds after the torch turns on and samples a 64 px grid with high-quality scaling instead of a 16 px thumbnail.

`npm run benchmark:pulse` scores coverage, error and false readings on realistic synthetic input: a 0.25% peak-to-peak face pulse with heart-rate variability, sensor noise sized to patch areas, exposure and white-balance drift, head motion with shading and glints, and a no-pulse control. It ranks engine changes. It cannot establish real-world accuracy.

The pipeline schedules approximately one analysis per active second with at most one in flight. It uses frame capture time when available, then presentation time or callback time. The recorder uses active milliseconds at the end of the input, never completion time or a guessed latency correction. Pause, resume and the transition from calibration reset the buffers and invalidate pending replies. Camera failure leaves missing samples. Results older than 1.4 seconds are dropped. A final incomplete or pending analysis can be missing at stop.

PulseLab normally prefers the medium window. BaseLine prefers the short observation when both short and medium pass and agree. Each window's fusion receives the tracked rate from the previous 4 seconds as its prior. The 10, 18 and 30 second checks allow boundary tolerance and limited short-window extension. Conflicts over 6 bpm are rejected. The Kalman tracker still requires confirmation of jumps over 12 bpm. It never supplies a predicted value during a rejection. The first HR channel uses the accepted **pre-Kalman** rate. Tracked rates are separate diagnostics. The input can still smooth abrupt changes. The processing delay field measures elapsed time from the last input frame to receipt, not physiological response delay.

HR windows that began in the previous phase, or in calibration before the session, are recorded and flagged with crossPhase = 1. Filter on that column to reproduce the earlier phase-contained analysis. A flagged reading mixes up to 10 seconds of the preceding phase, so the first seconds of a phase are smoothed toward the previous one. At session start the calibration frames move onto the session clock instead of being discarded, so readings are available from the first second. The exported windowMs is the input span of the reading. Inspect coverage and avoid interpreting a gap as delayed recovery. Keep the same estimator across study conditions. Legacy uses a different transition policy.

### Tracking mode

Fusion runs in tracking mode by default. Each second the engine analyzes one trailing window that grows from 5 to 10 seconds, so the first reading arrives after about 5 seconds of frames. A spectral HMM in 1 bpm states carries the rate across windows: the belief spreads by up to 3 bpm per second, then is multiplied by the current fused spectrum. A reading is reported only when the belief is concentrated (at least 0.2 within 5 bpm) and the running share of each new spectrum at the tracked rate (evidence) is at least 0.25. Brief motion or lighting flags keep their colour samples instead of restarting the window. Lost, multiple or badly posed faces still stop readings, and strong lighting changes or motion still withhold them. Without a fresh spectrum the belief is not advanced; after 6 seconds it is discarded. The recorder no longer applies its own SQI threshold; the engine decides acceptance. Patches are about three times larger than before and stay within the forehead-to-brow span.

### Evaluating on recorded video

`node scripts/dumpVideoFrames.mjs <video folder> <output folder>` runs BaseLine's own face tracker and patch sampler over each video frame by frame in Chrome and saves the engine input with one snapshot showing the sampled patches. `node scripts/evaluateVideos.mjs <output folder> [reference.json]` replays those frames through the worker logic once per second and reports coverage and agreement with a reference. A reference maps each video name to `{bpm}` or `{times, bpm}` and may mark seconds as uncertain. Compressed copies of recordings, such as messaging or AirDrop compatibility exports, lose much of the colour signal; evaluate original files where possible.

### Outputs and privacy

- Overview and Recovery Analysis use the first HR channel. Measurements CSV and session JSON retain secondary channels. The webcam CSV includes SQI, tracked rate, window span, processing delay, PRV, neural agreement, phase overlap and respiratory estimates. Blank means unavailable. SQI is a heuristic. A high value alone cannot validate an estimate.
- Relative BVP is resampled at 30 Hz with trimmed edges. Pulse intervals use beat timestamps in the IBI signal. Use Measurements CSV for these two time series. Optical intervals are distinct from ECG intervals. PRV uses RMSSD and SDNN after 30 seconds of clean intervals. RR requires 45 seconds, agreement between amplitude and interval modulation, and adequate variability. These exploratory measures require SQI ≥75, at least 24 fps and ≤2.5% missing input. They can span phases and do not enter HR recovery analysis.
- For optional diagnostic inference choose trusted EfficientPhys.onnx or TSCAN.onnx files in calibration before enabling the camera. See the [source conversion instructions](https://github.com/Sofiia-Bilyk/Physiological-Signals-Detection/blob/bb0de28687f5a032957fc96e98cd39d24b7c88e7/README.md) and check model terms. No weights are bundled. An isolated worker checks the expected numerical output before inference. Agreement is 1 when all selected models are within 5 bpm of the tracked rate, 0 for disagreement, blank for missing or stale results. Neural checks cannot supply or override HR. Model files and temporary crops are local only. No video, patches, raw RGB, face positions or landmarks are persisted. Treat exported derivatives as sensitive.
- Online runs use tab memory until reload. Local sessions can be saved to IndexedDB. Session JSON retains sensor metadata. Public demo sessions remain camera-free.

### Identical-input comparison

Run `npm run compare:webcam` for deterministic 60 s, 30 fps color streams. Both engines receive the same zone RGB and timestamps, with identical copies in the six tiles of each V2 zone. This isolates processing, bypassing optical tracking, worker latency and phase exclusions. First detection and response are observed at integer seconds. Response means the first accepted value within 3 bpm of the new target. Coverage includes warm-up.

| Synthetic input | Legacy POS | V2 accepted before Kalman | V2 tracked |
|---|---|---|---|
| 72 → 96 → 72 bpm at 20 and 40 s | 47/60, first 12 s | 43/60, first 10 s | 43/60, first 10 s |
| Delay after rise and fall | 6 s each | 10 s each | 10 s each |
| Flat colors | 0/60 | 0/60 | 0/60 |
| 72 bpm, loss over (25, 28] s | 35/60, returns after 12 s | 38/60, returns after 11 s | 38/60, returns after 11 s |

The slower step response is a limitation even before Kalman smoothing. The fusion prior adds about one second to an abrupt 24 bpm step; gradual changes such as the benchmark ramps are followed. Test real changes with a synchronized sensor before comparing recovery kinetics. Run `npm run check:webcam` for an isolated browser test with synthetic tracker output and `npm run check:lab` for the legacy path and participant workflows. These tests cannot establish accuracy. No physical paired recordings or compatible model weights were supplied.

## Legacy POS method and known limits

The browser loads the [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js) runtime and [Google model version 1](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) locally. The model's SHA-256 is 64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff. Review redistribution terms before deployment.

Three landmark-relative boxes sample forehead and cheeks. BaseLine keeps mean RGB in a rolling memory buffer. It does not save frames, RGB or landmarks. Online runs keep derived measurements in page memory until reload. Localhost runs can be saved to IndexedDB. Derived data may still be sensitive.

The tracker dampens small shifts in the three sample boxes. Isolated interruptions invalidate the current estimate but preserve earlier samples. Spectral analysis requires at least 100 observed points over at least 9.7 seconds, rejects gaps longer than 450 ms and allows gaps over 120 ms to occupy at most 10% of the window. It suppresses extreme spikes for spectral estimation only. No samples are generated for missing frames. The calibration bar reflects elapsed window coverage, not accuracy.

The projection adapts [Wang et al., Algorithmic Principles of Remote PPG](https://pubmed.ncbi.nlm.nih.gov/28113245/) for streaming. Each sample uses the final projected value of a trailing 1.6-second window. This differs from offline overlap-add POS. The relative pulse trace has arbitrary units. The estimator evaluates a Hann-weighted spectrum using callback times and a 10-second trailing window. Timing is relative to the session clock, not sensor exposure time. Pausing clears the window and excludes paused time.

The 42–180 bpm acceptance range, 55% spectral concentration within ±8 bpm, frame count, motion, brightness and other thresholds are provisional engineering choices. They can reject true pulses or accept rhythmic movement or lighting. Quality is not a calibrated probability. Model inference runs on the browser thread and may add timing jitter. Use recorded timings and measure latency on target equipment. Estimates can span adjacent phases. Treat early recovery windows with particular caution.

## Verification and validation

- Run `npm test` for known frequencies, artifacts, timing, missing data and comparison math.
- Run `npm run check:lab` with Chrome installed. It uses fake media and a test-only synthetic color source in an isolated profile. No physical camera is required.
- For human research obtain applicable ethics review and explicit consent first. Record a synchronized independent reference such as ECG with beat timestamps. Use distinct participants for tuning and held-out evaluation.
- Log a common start marker, measure clock offset and drift, remove interruptions from both clocks, and exclude windows crossing interruptions. For V2 match each exported timestamp and windowMs. For Legacy use the trailing 10 seconds ending at each integer active second. Compare on shared eligible windows and also report availability separately. Validate intervals against beat annotations and respiration against an independent breathing reference. Preserve missing reference windows as omitted rows. Never infer reference values from the webcam.
- Open the saved session in Dashboard → Overview → Compare with a synchronized reference. Supply a two-column UTF-8 CSV headed `timestampMs,bpm`. Each subsequent line contains an elapsed active millisecond and reference BPM. Use increasing, unique timestamps. Local matching consumes each usable estimate at most once within ±499 ms. The file stays in memory. Download the estimates CSV for independent checks.
- Report matched counts, unmatched windows and coverage alongside MAE, RMSE, signed error (estimate minus reference) and exploratory bias ±1.96 SD. The displayed limits ignore clustering and serial correlation. For inference use participant-level summaries and repeated-measures agreement methods with uncertainty.
- Assess baseline, arithmetic, washout, rest and paced breathing separately. Include multiple cameras, lighting conditions, motion levels and skin tones with consent. Check subgroup error and missingness. Document failure cases, preprocessing, acceptance criteria and exclusions before examining held-out results. Do not claim validated performance from synthetic tests.
