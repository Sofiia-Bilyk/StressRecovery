# BaseLine webcam validation

## Scope

This is an experimental optical estimate of pulse rate. Real-world measurement accuracy has not been established. The camera does not measure ECG, HRV, psychological stress or electrodermal activity. Avoid using the output to make health decisions.

Select Estimated heart rate in a research draft. Retain a calibration phase before baseline. After consent and practice, the participant can enable the camera or continue without it. Use HTTPS or localhost. Calibration is a readiness check outside recorded session time. It continues until the participant starts or skips. The demo remains camera-free.

## Method and known limits

The browser loads the [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js) runtime and [Google model version 1](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) locally. The model's SHA-256 is 64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff. Review redistribution terms before deployment.

Three landmark-relative boxes sample forehead and cheeks. BaseLine keeps mean RGB in a rolling memory buffer. It does not save frames, RGB or landmarks. Online runs keep derived measurements in page memory until reload. Localhost runs can be saved to IndexedDB. Derived data may still be sensitive.

The tracker dampens small shifts in the three sample boxes. Isolated interruptions invalidate the current estimate but preserve earlier samples. Spectral analysis requires at least 100 observed points over at least 9.7 seconds, rejects gaps longer than 450 ms and allows gaps over 120 ms to occupy at most 10% of the window. It suppresses extreme spikes for spectral estimation only. No samples are generated for missing frames. The calibration bar reflects elapsed window coverage, not accuracy.

The projection adapts [Wang et al., Algorithmic Principles of Remote PPG](https://pubmed.ncbi.nlm.nih.gov/28113245/) for streaming. Each sample uses the final projected value of a trailing 1.6-second window. This differs from offline overlap-add POS. The relative pulse trace has arbitrary units. The estimator evaluates a Hann-weighted spectrum using callback times and a 10-second trailing window. Timing is relative to the session clock, not sensor exposure time. Pausing clears the window and excludes paused time.

The 42–180 bpm acceptance range, 55% spectral concentration within ±8 bpm, frame count, motion, brightness and other thresholds are provisional engineering choices. They can reject true pulses or accept rhythmic movement or lighting. Quality is not a calibrated probability. Model inference runs on the browser thread and may add timing jitter. Use recorded timings and measure latency on target equipment. Estimates can span adjacent phases. Treat early recovery windows with particular caution.

## Verification and validation

- Run `npm test` for known frequencies, artifacts, timing, missing data and comparison math.
- Run `npm run check:lab` with Chrome installed. It uses fake media and a test-only synthetic color source in an isolated profile. No physical camera is required.
- For human research obtain applicable ethics review and explicit consent first. Record a synchronized independent reference such as ECG with beat timestamps. Use distinct participants for tuning and held-out evaluation.
- Log a common start marker, measure clock offset and drift, remove interruptions from both clocks, and exclude windows crossing interruptions. Compute reference BPM over the same trailing 10 seconds ending at each integer active second. Preserve missing reference windows as omitted rows. Never infer reference values from the webcam.
- Open the saved session in Dashboard → Overview → Compare with a synchronized reference. Supply a two-column UTF-8 CSV headed `timestampMs,bpm`. Each subsequent line contains an elapsed active millisecond and reference BPM. Use increasing, unique timestamps. Local matching consumes each usable estimate at most once within ±499 ms. The file stays in memory. Download the estimates CSV for independent checks.
- Report matched counts, unmatched windows and coverage alongside MAE, RMSE, signed error (estimate minus reference) and exploratory bias ±1.96 SD. The displayed limits ignore clustering and serial correlation. For inference use participant-level summaries and repeated-measures agreement methods with uncertainty.
- Assess baseline, arithmetic, washout, rest and paced breathing separately. Include multiple cameras, lighting conditions, motion levels and skin tones with consent. Check subgroup error and missingness. Document failure cases, preprocessing, acceptance criteria and exclusions before examining held-out results. Do not claim validated performance from synthetic tests.
