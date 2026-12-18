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
  const guides: {title:string; steps:[string,string,string][]; note:string}[] = [
    {title:'Start a study',steps:[
      ['create','In Study Library, choose Create Study and name your experiment.','Create Study card in Study Library'],
      ['run','Check the participant code and save the draft. Choose Run session, or try the short demo first.','Save draft, Try demo and Run session buttons'],
    ],note:'Use Study Library to create a protocol or open an example. In Virtual Lab, try the temporary demo or save a valid draft, run it and choose whether to keep the results. A repeated code links sessions. Check the participant code each time.'},
    {title:'Edit the protocol timeline',steps:[
      ['timeline','Select a phase to edit it. Use + to insert a phase or × to delete one. Hover over a desktop card to reveal ×.','Timeline cards with an insert control and a delete button'],
      ['edit','Change the duration or instructions and choose Apply changes. Use the arrows to move a phase.','Apply changes and arrows for moving a phase left or right'],
    ],note:'Keep Welcome and consent first. If you select Estimated heart rate, put Camera calibration second. Include at least one activity. Resolve any red messages and save your changes before starting.'},
    {title:'Consent and webcam calibration',steps:[
      ['consent','Let participants read the information and decide whether to take part.','Voluntary participation checkbox'],
      ['enable','Camera access requires separate consent. Participants can continue without it.','I agree · Enable camera and Continue without camera'],
      ['camera','Face a steady light. After 15 seconds, participants can start even with no signal, retry calibration or skip the camera.','No signal warning with start, retry and skip controls'],
    ],note:'Obtain appropriate ethics review and consent before human research. Use codes without names. Files may contain sensitive data. Agree on retention and withdrawal arrangements. The webcam uses local frames and only saves derived estimates and quality when the session is saved. No camera metric establishes psychological stress.'},
    {title:'Import physiological recordings',steps:[
      ['import','Choose Import Dataset in Study Library and select files for one session.','Import Dataset card'],
      ['mapping','Match the timestamp column and time unit to your file. Check each measurement and its unit.','Time in milliseconds and heart rate in bpm'],
    ],note:'Choose Import Dataset. Use one session per import and one measurement per numeric column. Repeat imports into the same study to add participants or sessions. Match column names, units and condition names across files. Enter elapsed seconds or milliseconds, or a fixed sampling rate. Empty cells, NA, NaN and null remain missing.'},
    {title:'Check the sampling rate',steps:[
      ['sampling','For a recording with evenly spaced samples and no time column, choose Generate from Hz. Enter the sampling rate in Hz and check the measurement unit.','Pulse.csv with heart rate in bpm sampled once per second'],
    ],note:'Use the rate supplied with your recording. For example, 1 Hz means one sample per second. If samples arrive at irregular intervals, include an elapsed time column instead. Files with a recognized start time and sampling rate use those values automatically and align to the earliest start.'},
    {title:'Define phases during import',steps:[
      ['phases','Choose Add phase for each interval. Set the name, type and start and end in seconds. Then review and save the import.','Rest marked as recovery from 40 to 60 seconds'],
    ],note:'Avoid overlapping intervals. For recovery comparisons, include a baseline and pair each stress interval with its recovery. Keep condition names consistent across sessions.'},
    {title:'Read the signals',steps:[
      ['signals','Open Signal Analysis and select a channel. Set the time range and the number of samples to average.','Interval from 0 to 30 seconds with a three-sample trailing average'],
      ['chart','Inspect the plotted signal. Use Export processed CSV to save the selected interval.','Heart rate chart with processed CSV export'],
    ],note:'HR describes heart rate, EDA skin conductance, BVP relative blood volume pulse, IBI beat intervals and TEMP skin temperature. Select channels and an interval under Signal Analysis. A trailing average smooths fluctuations and can delay features. Download the processed samples without changing the source.'},
    {title:'Interpret recovery',steps:[
      ['recovery','In Recovery Analysis, select a signal and a baseline recorded before the stress task.','Heart rate and reference baseline selectors'],
      ['cycle','Check each pair’s coverage and status. Here, both intervals have full coverage but the app still reports insufficient data. Leave the return time unreported.','Arithmetic and rest cycle with signal coverage and return status'],
    ],note:'Distance reduction = 100 × (1 − |recovery − baseline| / |stress − baseline|). Negative values indicate movement farther away. The time to return requires sustained windows in the baseline band. Half-time uses the first window within half the initial distance. Absolute area integrates window distances over minutes. A shared baseline can obscure drift between cycles.'},
    {title:'Compare conditions',steps:[
      ['compare','Open Comparisons and choose A and B. The difference is B minus A.','Arithmetic selected as A and Rest as B'],
      ['paired','Check how many participants have both conditions before comparing the means.','Three paired participants and no incomplete pairs'],
    ],note:'Comparisons groups matching names and units. B minus A is computed within participants. The paired t interval uses the standard error of differences. Cohen’s dz divides mean change by the sample SD of differences. Pearson r measures linear association. Check outliers, independence, order and missingness. Repeated-measures ANOVA uses complete participants and assumes sphericity.'},
    {title:'Back up and restore',steps:[
      ['backup','Open Manage and choose Back up study. Store the JSON file privately.','Back up study button'],
      ['restore','In Study Library, open Import Dataset, select the backup JSON and choose Restore copy.','Restore copy button'],
    ],note:'Open a study and choose Manage → Back up study. Store the JSON privately. Import Dataset restores a separate copy. Session JSON contains one session only. PNG downloads and CSV exports are for analysis.'},
  ]
  return (
    <article className="desk mx-auto max-w-3xl space-y-5">
      <h1 className="text-[28px] font-semibold">Documentation</h1>
      <p>Orange outlines mark the controls to look for. Select any screenshot to enlarge it. Examples use simulated data.</p>
      <nav aria-label="Guide topics" className="grid gap-2 text-sm sm:grid-cols-2">
        {guides.map(({title},i)=><a key={title} href={'#topic-'+i} className="text-primary underline underline-offset-4">{title}</a>)}
      </nav>
      {guides.map(({title,steps,note},i)=>(
        <section id={'topic-'+i} key={title} className="scroll-mt-6 space-y-5">
          <h2>{title}</h2>
          <ol className="space-y-6">
            {steps.map(([image,instruction,alt],j)=>{
              const src=import.meta.env.BASE_URL+'guide/'+image+'.png'
              return <li key={image} className="space-y-3">
                <div className="flex items-start gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-sm text-white">{j+1}</span>
                  <p>{instruction}</p>
                </div>
                <button type="button" aria-label={'Enlarge '+alt} aria-haspopup="dialog"
                  className="group relative block cursor-zoom-in !p-1"
                  onClick={()=>(document.getElementById('view-'+image) as HTMLDialogElement).showModal()}>
                  <img src={src} alt={alt} loading="lazy" className="max-h-96 rounded-md object-contain"/>
                </button>
                <dialog id={'view-'+image} aria-label={alt} className="m-auto max-h-[90dvh] max-w-[94vw] rounded-xl p-4 backdrop:bg-black/60">
                  <form method="dialog" className="sticky left-0 top-0 mb-3 flex items-center justify-between gap-4 bg-white">
                    <strong>{title}</strong><button>Close</button>
                  </form>
                  <div className="overflow-auto" tabIndex={0}><img src={src} alt={alt} loading="lazy" className="max-w-none"/></div>
                </dialog>
              </li>
            })}
          </ol>
          <details className="border-t border-border pt-3 text-sm">
            <summary className="cursor-pointer font-medium text-primary">{i===2 ? 'Participant privacy' : 'Details and tips'}</summary>
            <p className="mt-2 leading-6">{note}</p>
          </details>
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
