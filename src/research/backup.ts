import {isCameraSignal} from '../types/signal.ts'
import { z } from 'zod'
import { types, phaseTypes, type Bundle } from './data.ts'
import { templates, sources } from '../lab/protocol.ts'
import { validateSignal } from '../validation/validateSignal.ts'

const text = z.string(),
  id = text.min(1),
  n = z.number()
const named = z.object({ id, name: text })
const protocol = z.object({
  webcamEngine: z.enum(['v2','legacy']).optional(),
  version: z.literal(1),
  participantCode: text,
  order: z.enum(['Fixed', 'Counterbalanced', 'Randomized']),
  difficulty: z.enum(['Easy', 'Moderate', 'Hard']),
  measurements: z.array(z.enum(Object.values(sources).flat())),
  phases: z.array(
    named.extend({ kind: z.enum(Object.keys(templates)), seconds: n, instructions: text }),
  ),
  deadline: n.optional(),
  inhale: n.optional(),
  exhale: n.optional(),
  demo: z.literal(false).optional(),
})
const schema = z.object({
  format: z.literal('BaseLine-1'),
  study: named.extend({
    previousStatus: z.enum(['draft', 'active', 'completed', 'archived']).optional(),
    source: z.enum(['virtual-lab', 'imported', 'example', 'simulated']),
    status: z.enum(['draft', 'active', 'completed', 'archived']),
    description: text,
    createdAt: text,
    updatedAt: text,
    researchQuestion: text.optional(),
    hypothesis: text.optional(),
    participants: z.array(z.object({ id, code: id, createdAt: text, notes: text.optional() })),
    conditions: z.array(named.extend({ description: text.optional() })),
    protocol: protocol.optional(),
    versions: z.array(z.object({ at: text, protocol })).optional(),
  }),
  sessions: z.array(
    z.object({
      id,
      studyId: id,
      participantId: id,
      status: z.enum(['completed', 'withdrawn', 'interrupted', 'in-progress']),
      isDemo: z.boolean(),
      startedAt: text.nullable(),
      endedAt: text.nullable().optional(),
      durationMs: n.nonnegative().nullable(),
      notes: text.optional(),
      phases: z.array(
        named.extend({
          type: z.enum(phaseTypes),
          startTimeMs: n,
          endTimeMs: n.nullable(),
          conditionId: text.optional(),
          cycle: n.optional(),
        }),
      ),
      events: z.array(z.object({ id, timestampMs: n, type: text, description: text.optional() })),
      protocol: protocol.optional(),
    }),
  ),
  signals: z.array(
    z.object({
      id,
      sessionId: id,
      type: z.enum(types),
      method: z.enum([
        'wearable',
        'laboratory-sensor',
        'webcam-rppg',
        'contact-ppg',
        'self-report',
        'behavioral-task',
        'derived',
        'simulated',
        'unknown',
      ]),
      samplingRateHz: n.nullable(),
      timestampsMs: z.array(n),
      isProcessed: z.boolean(),
      sourceSignalId: text.optional(),
      deviceName: text.optional(),
      processingDescription: text.optional(),
      channels: z.array(
        named.extend({
          unit: text,
          values: z.array(n.nullable()),
          quality: z
            .array(z.enum(['good', 'missing', 'unknown', 'questionable', 'unreliable']))
            .optional(),
        }),
      ),
    }),
  ),
})
export function restore(input: unknown): Bundle {
  const parsed = schema.safeParse(input)
  if (!parsed.success)
    throw Error('Invalid BaseLine backup at ' + parsed.error.issues[0].path.join('.'))
  const { study, sessions, signals } = parsed.data as Bundle
  function remap(items: { id: string }[]) {
    const map = new Map(items.map((item) => [item.id, crypto.randomUUID()]))
    if (items.length !== map.size) throw Error('Duplicate record IDs.')
    return (key: string) => {
      const next = map.get(key)
      if (!next) throw Error('Broken backup reference.')
      return next
    }
  }
  const participant = remap(study.participants),
    session = remap(sessions),
    signal = remap(signals)
  const newId = crypto.randomUUID()
  if (new Set(study.participants.map(p=>p.code)).size !== study.participants.length)
    throw Error('Participant codes must be unique.')
  for (const p of study.participants) p.id = participant(p.id)
  for (const s of sessions) {
    if (
      s.studyId !== study.id ||
      s.phases.some(
        (p) =>
          p.endTimeMs !== null &&
          (p.endTimeMs < p.startTimeMs || p.endTimeMs - p.startTimeMs > 604800000),
      )
    )
      throw Error('Invalid session or phase range.')
    s.studyId = newId
    s.id = session(s.id)
    s.participantId = participant(s.participantId)
  }
  for (const s of signals) {
    if (
      !validateSignal(s).isValid &&
      !(
        isCameraSignal(s) &&
        !s.timestampsMs.length &&
        s.channels.length &&
        s.channels.every((c) => !c.values.length)
      )
    )
      throw Error('Invalid signal in backup.')
    s.id = signal(s.id)
    s.sessionId = session(s.sessionId)
    if (s.sourceSignalId) s.sourceSignalId = signal(s.sourceSignalId)
  }
  study.id = newId
  study.name += ' (restored)'
  study.updatedAt = new Date().toISOString()
  return { study, sessions, signals }
}
