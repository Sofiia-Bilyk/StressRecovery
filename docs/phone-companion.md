# Virtual Lab phone camera

1. Open the deployed BaseLine HTTPS site on a laptop. In Researcher setup choose Estimated heart rate and PulseLab V2. Save and run the study.
2. After consent and preparation, choose **Use phone camera**. Scan the one-time QR code within two minutes using the phone's ordinary camera. Both devices need internet access for pairing and a network that permits direct communication. Use the same private Wi-Fi.
3. Open the link in a current mobile browser. Check the site address. On iPhone, choose **Allow camera and pair** to open the camera locally before network discovery. To pair first, choose **Pair with laptop**, then **I agree · Enable phone camera**. The phone uses its front camera for facial pulse estimation. Prop it up with steady frontal lighting. Keep the page visible and screen awake.
4. Choose **Start with phone** on the laptop once the signal passes or the 15-second wait expires. Weak measurements stay missing. Follow the tasks on the laptop. Pause and resume there. **Disconnect phone** ends camera collection. The laptop can finish the session with missing samples or withdraw and discard.
5. Save or open temporary results on the laptop. Check the source in Overview and examine timing and missingness in the estimates CSV. Online sessions clear on reload. Downloaded files persist.

## Pairing and data handling

The QR is a private capability. Never share it or save a screenshot. Its fragment carries a random peer ID and a random 256-bit key. The phone removes the fragment from browser history on load. A camera scanner may retain a history of scanned links. The laptop accepts a single connection. Generating a new code invalidates the previous one.

PeerJS Cloud provides signaling by default. The service sees network and pairing metadata including IP addresses, peer identifiers and connection negotiation. No participant code, task answers, study content, video, audio or measurements are sent through the signaling service. A direct WebRTC data channel carries control, calibration status and selected derived measurements. Messages additionally use Web Crypto AES-GCM with fresh random IVs, role checks and ordered sequence numbers. No camera stream is attached to the connection. There is no TURN relay or external STUN server. Both devices leave signaling after the encrypted handshake. Researchers should review third-party signaling before enrolling participants. To host a private PeerServer, set VITE_PEER_HOST to the hostname and VITE_PEER_PORT to the TLS port (default 443) at build time. Use its default path and key.

PulseLab runs locally on the phone with classical fusion. Laptop webcam, optional neural files and legacy POS remain separate laptop options. No model, study or raw frames are transferred. The phone sends derived pulse waveforms, intervals, variability, estimated respiration, HR and quality data only after the laptop starts. The laptop applies the normal V2 acceptance rules, stores results and controls experiment time. Physiological derivatives remain sensitive. No accuracy advantage over a laptop camera has been established.

## Synchronization and failures

Pairing requires three clock probes with round trips up to 200 ms. The minimum-delay probe among ten recent probes estimates the phone clock offset from the laptop midpoint. Offset freezes during recording. A shift over 100 ms or eight seconds without synchronization ends the link. Asymmetric delay and camera timestamps introduce uncertainty. The CSV delay includes transport. Pause disables the phone video track, suppresses measurements and resets analysis. Resume starts a fresh analysis window and command generation. Late packets from previous generations are ignored. Missing or stale updates remain gaps. See [webcam validation](webcam-validation.md) for overlap, latency and reference requirements.

Localhost QR links refer to the scanning device itself. Use a shared HTTPS deployment for physical phones. Guest Wi-Fi isolation, firewalls, unsupported browsers, backgrounding or a locked screen may interrupt pairing. Retry with a new QR during setup, switch to laptop camera or continue without camera. A disconnected session cannot silently reconnect.

## Verification

- Run `npm run check:phone` with Chrome installed. Two independent browser contexts use a loopback PeerServer, a real QR decoder, WebRTC and synthetic region colors. The test checks camera consent, laptop camera inactivity, pause, resume, stopping tracks, saving, reopening and CSV values.
- Set CAMERA_FIRST=1 for permission before pairing. Set TEST_LOSS=1 for disconnection and withdrawal. Set PUBLIC_SIGNAL=1 to use the configured public signaling service with synthetic inputs.
- Before research use, repeat with physical phones and the deployed site. Verify camera permissions, local-network access, sleep, battery and thermal behavior, dropouts and timestamp drift against an independent synchronized sensor.
