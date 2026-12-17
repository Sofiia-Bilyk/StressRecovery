import { useState } from 'react'
import type { Study } from '../types/study'
import type { Session } from '../types/session'
import { snapshot, writeBundle } from '../storage/bundles'
import { download } from './data'
import { restore } from './backup'
import { prepareStudy } from '../lab/protocol'

interface Props {
  study: Study
  sessions: Session[]
  update: (s: Study) => void
}
export default function Manage({ study, sessions, update }: Props) {
  const [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const [selected, select] = useState(study.participants[0]?.id ?? '')
  const current = study.participants.find((p) => p.id === selected)
  async function action(task: () => Promise<void>) {
    wait(true)
    fail('')
    try {
      await task()
    } catch (e) {
      fail(String(e))
    } finally {
      wait(false)
    }
  }
  const edit = (patch: Partial<Study>, remove?: string) =>
    action(async () => {
      update(
        await writeBundle(
          { study: { ...study, ...patch }, sessions: [], signals: [] },
          true,
          remove,
        ),
      )
    })
  function copy(backup: boolean) {
    return action(async () => {
      const data = { format: 'BaseLine-1', ...(await snapshot(study)) }
      if (backup) download('BaseLine-backup.json', JSON.stringify(data))
      else {
        const bundle = restore(data)
        bundle.study.name = study.name + ' (copy)'
        update(await writeBundle(bundle))
      }
    })
  }
  return (
    <fieldset className="desk my-6 min-w-0 space-y-5" disabled={busy}>
      <section className="space-y-4">
        <h2>Study management</h2>
        <div className="fields">
          <button className="primary" onClick={() => copy(true)}>
            Back up study
          </button>
          <button onClick={() => copy(false)}>Duplicate with data</button>
          <button
            onClick={() =>
              edit({
                status:
                  study.status === 'archived' ? (study.previousStatus ?? 'draft') : 'archived',
                previousStatus: study.status,
              })
            }
          >
            {study.status === 'archived' ? 'Unarchive' : 'Archive study'}
          </button>
        </div>
        <p>
          Backups include participant codes, responses, protocols and signals. Keep them private.
          Restore a separate copy through Import Dataset.
        </p>
        {study.protocol && (
          <details>
            <summary>Protocol history · {(study.versions?.length ?? 0) + 1} versions</summary>
            {[...(study.versions ?? []), { at: study.updatedAt, protocol: study.protocol }].map(
              ({ at, protocol }, i) => (
                <div key={i} className="fields my-2">
                  v{i + 1} · {new Date(at).toLocaleString()} · {protocol.phases.length} phases
                  <button
                    onClick={() =>
                      download('protocol-v' + (i + 1) + '.json', JSON.stringify(protocol, null, 2))
                    }
                  >
                    Export v{i + 1}
                  </button>
                  {protocol !== study.protocol && (
                    <button
                      onClick={() =>
                        edit({
                          ...prepareStudy({
                            ...study,
                            protocol: { ...protocol, participantCode: '' },
                          }),
                          updatedAt: study.updatedAt,
                          versions: [
                            ...(study.versions ?? []),
                            { at: study.updatedAt, protocol: study.protocol! },
                          ],
                        })
                      }
                    >
                      Restore v{i + 1}
                    </button>
                  )}
                </div>
              ),
            )}
          </details>
        )}
      </section>
      <section className="space-y-4">
        <h2>Participant records</h2>
        <label>
          Choose record
          <select value={selected} onChange={(e) => select(e.target.value)}>
            <option value="">Add participant</option>
            {study.participants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code}
              </option>
            ))}
          </select>
        </label>
        <form
          key={selected}
          className="fields"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget),
              code = String(form.get('code')).trim(),
              notes = String(form.get('notes')).trim()
            if (!/^[A-Za-z0-9_-]{1,32}$/.test(code) || study.participants.some((p) => p.id !== selected && p.code === code)) {
              fail('Choose a unique code of up to 32 letters, numbers, underscores or hyphens.')
              return
            }
            const people = current
              ? study.participants.map((p) => (p === current ? { ...p, code, notes } : p))
              : [
                  ...study.participants,
                  { id: crypto.randomUUID(), code, notes, createdAt: new Date().toISOString() },
                ]
            const protocol =
              current && study.protocol?.participantCode === current.code
                ? { ...study.protocol, participantCode: code }
                : study.protocol
            edit({ participants: people, protocol })
          }}
        >
          <label>
            Anonymous code
            <input
              name="code"
              required
              maxLength={32}
              defaultValue={current?.code}
            />
          </label>
          <label>
            Notes without identifiers
            <input name="notes" defaultValue={current?.notes} />
          </label>
          <button>Save participant</button>
        </form>
        {sessions
          .filter((s) => s.participantId === selected)
          .map((s) => (
            <div className="fields" key={s.id}>
              {s.startedAt ? new Date(s.startedAt).toLocaleString() : 'Imported session'} ·{' '}
              {s.notes} · {s.phases.length} phases
              <button
                onClick={() => {
                  if (window.confirm('Permanently delete this session and all its measurements?'))
                    edit({}, s.id)
                }}
              >
                Delete session
              </button>
            </div>
          ))}
      </section>
      {busy && <p>Working…</p>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  )
}
