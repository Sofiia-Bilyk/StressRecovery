import { useEffect, useState } from 'react'
import { initial, preferences, appearance } from './preferences'

export function Settings() {
  const [p, set] = useState(preferences)
  const [notice, notify] = useState('')
  const [storage, read] = useState('Checking storage…')
  useEffect(() => {
    if (!navigator.storage?.estimate) return
    navigator.storage
      .estimate()
      .then((s) =>
        read(
          Math.round((s.usage ?? 0) / 1048576) +
            ' MB used of approximately ' +
            Math.round((s.quota ?? 0) / 1048576) +
            ' MB available for this origin.',
        ),
      )
      .catch(() => read('Storage estimates unavailable.'))
  }, [])
  const toggles = {
    webcam: 'Offer optional webcam in new protocols',
    hidePreview: 'Hide imported sample values during mapping',
    large: 'Larger text',
    contrast: 'Higher contrast',
    motion: 'Reduce motion',
  }
  return (
    <form
      className="desk mx-auto max-w-3xl space-y-6"
      onSubmit={(e) => {
        e.preventDefault()
        try {
          localStorage.setItem('baseline.preferences', JSON.stringify(p))
          appearance()
          notify('Preferences saved on this device.')
        } catch {
          notify('Browser storage unavailable.')
        }
      }}
    >
      <h1 className="text-[28px] font-semibold">Settings</h1>
      <section className="space-y-4">
        <h2>New experiment defaults</h2>
        <div className="fields">
          {(['deadline', 'inhale', 'exhale'] as const).map((key, i) => (
            <label key={key}>
              {['Response limit', 'Inhale', 'Exhale'][i]} (s)
              <input
                type="number"
                min="1"
                max="60"
                required
                value={p[key] || ''}
                onChange={(e) => set({ ...p, [key]: +e.target.value })}
              />
            </label>
          ))}
          <label>
            Preferred camera rate
            <select value={p.fps} onChange={(e) => set({ ...p, fps: +e.target.value })}>
              {[24, 30, 60].map((x) => (
                <option key={x} value={x}>
                  {x} fps
                </option>
              ))}
            </select>
          </label>
        </div>
        <p>
          Existing protocols retain their settings. Participants choose a camera during calibration
          and can decline.
        </p>
      </section>
      <section className="space-y-4">
        <h2>Privacy and accessibility</h2>
        {(Object.keys(toggles) as (keyof typeof toggles)[]).map((key) => (
          <label className="block" key={key}>
            <input
              type="checkbox"
              checked={p[key]}
              onChange={(e) => set({ ...p, [key]: e.target.checked })}
            />{' '}
            {toggles[key]}
          </label>
        ))}
      </section>
      <section className="space-y-3">
        <h2>Local storage</h2>
        <p>{storage}</p>
        <p>
          Records stay in this browser profile. Back up before clearing site data. Use Manage to
          remove individual sessions or the Library to delete an entire study.
        </p>
        <button
          type="button"
          onClick={async () => {
            try {
              notify(
                (await navigator.storage.persist())
                  ? 'Persistent storage granted.'
                  : 'Browser declined persistence. Keep a backup.',
              )
            } catch {
              notify('Persistence unavailable.')
            }
          }}
        >
          Request persistent storage
        </button>
      </section>
      <div className="fields">
        <button className="primary">Save preferences</button>
        <button type="button" onClick={() => set(initial)}>
          Reset form
        </button>
        <p role="status">{notice}</p>
      </div>
    </form>
  )
}

export function Documentation() {
  const entries = [
    [
      'Start a study',
      'Use Study Library to create a protocol or open an example. In Virtual Lab, try the temporary demo or save a valid draft, run it and choose whether to keep the results. A repeated code links sessions. Check the participant code each time.',
    ],
    [
      'Import recordings',
      'Choose Import Dataset. Use one session per import and one measurement per numeric column. Repeat imports into the same study to add participants or sessions. Match column names, units and condition names across files. Enter elapsed seconds or milliseconds, or a fixed sampling rate. Empty cells, NA, NaN and null remain missing.',
    ],
    [
      'Empatica E4',
      'Select HR.csv, EDA.csv, BVP.csv, TEMP.csv or ACC.csv together. Use original regular files with start epoch and sampling rate rows. Channels align to the earliest start. Map event tags manually by entering phases. Convert irregular IBI files to a header CSV with elapsed times before importing.',
    ],
    [
      'Define phases',
      'Enter non-overlapping intervals in seconds. Pair each stress and recovery interval with the same cycle number. Use consistent names such as Passive rest and Guided breathing for comparisons. Include a resting or working baseline.',
    ],
    [
      'Read the signals',
      'HR describes heart rate, EDA skin conductance, BVP relative blood volume pulse, IBI beat intervals and TEMP skin temperature. Select channels and an interval under Signal Analysis. A trailing average smooths fluctuations and can delay features. Download the processed samples without changing the source.',
    ],
    [
      'Interpret recovery',
      'Distance reduction = 100 × (1 − |recovery − baseline| / |stress − baseline|). Negative values indicate movement farther away. The time to return requires sustained windows in the baseline band. Half-time uses the first window within half the initial distance. Absolute area integrates window distances over minutes. A shared baseline can obscure drift between cycles.',
    ],
    [
      'Compare conditions',
      'Comparisons groups matching names and units. B minus A is computed within participants. The paired t interval uses the standard error of differences. Cohen’s dz divides mean change by the sample SD of differences. Pearson r measures linear association. Check outliers, independence, order and missingness. Repeated-measures ANOVA uses complete participants and assumes sphericity.',
    ],
    [
      'Protect participant data',
      'Obtain appropriate ethics review and consent before human research. Use codes without names. Files may contain sensitive data. Agree on retention and withdrawal arrangements. The webcam uses local frames and only saves derived estimates and quality when the session is saved. No camera metric establishes psychological stress.',
    ],
    [
      'Back up and restore',
      'Open a study and choose Manage → Back up study. Store the JSON privately. Import Dataset restores a separate copy. Session JSON contains one session only. PNG downloads and CSV exports are for analysis.',
    ],
  ]
  return (
    <article className="desk mx-auto max-w-3xl space-y-5">
      <h1 className="text-[28px] font-semibold">Documentation</h1>
      {entries.map(([title, body]) => (
        <section key={title}>
          <h2>{title}</h2>
          <p className="mt-2 leading-6">{body}</p>
        </section>
      ))}
      <section className="space-y-3">
        <h2>Methods and sources</h2>
        <p>
          <a href="https://www.itl.nist.gov/div898/handbook/prc/section3/prc311.htm">
            NIST · Paired observations
          </a>
        </p>
        <p>
          <a href="https://pubmed.ncbi.nlm.nih.gov/28113245/">
            Wang et al. · Remote photoplethysmography
          </a>
        </p>
        <p>
          <a href="https://pubmed.ncbi.nlm.nih.gov/22185462/">
            Respiratory modulation of pulse signals
          </a>
        </p>
        <p>
          <a href="https://pubmed.ncbi.nlm.nih.gov/32498055/">
            Pulse variability and heart rate variability
          </a>
        </p>
        <p>
          <a href="https://physionet.org/content/neuro-stress-resilience-hci/1.0.0/">
            PhysioNet · Stress resilience during human-computer interaction
          </a>
        </p>
      </section>
    </article>
  )
}
