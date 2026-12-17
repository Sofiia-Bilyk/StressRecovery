import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { X } from 'lucide-react'

import { createStudy, saveStudy } from '../storage/studyRepository'
import type { Study } from '../types/study'

interface StudyDialogProps {
  study?: Study
  onClose: () => void
  onSaved: (study: Study) => void
}

const inputStyle = `
  mt-2 w-full rounded-lg border border-border
  bg-background px-3 py-2.5 text-sm font-normal
  placeholder:text-muted focus:border-primary
`

export default function StudyDialog({
  study,
  onClose,
  onSaved,
}: StudyDialogProps) {
  const isEditing = Boolean(study)
  const dialogRef = useRef<HTMLDialogElement>(null)

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const dialog = dialogRef.current

    dialog?.showModal()

    return () => dialog?.close()
  }, [])

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (saving) return

    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()

    if (!name) {
      setError('Please enter a study name.')
      return
    }

    const now = new Date().toISOString()

    const updatedStudy: Study = {
      ...study,
      id: study?.id ?? crypto.randomUUID(),
      name,
      description: String(form.get('description') ?? '').trim(),
      researchQuestion:
        String(form.get('researchQuestion') ?? '').trim(),
      hypothesis:
        String(form.get('hypothesis') ?? '').trim(),
      source: study?.source ?? 'virtual-lab',
      status: study?.status ?? 'draft',
      participants: study?.participants ?? [],
      conditions: study?.conditions ?? [],
      createdAt: study?.createdAt ?? now,
      updatedAt: now,
    }

    setSaving(true)
    setError('')

    try {
      if (isEditing) {
        updatedStudy.updatedAt = (await saveStudy(updatedStudy)).updatedAt
      } else {
        await createStudy(updatedStudy)
      }

      onSaved(updatedStudy)
    } catch {
      setError('Unable to save the study. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="create-study-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) onClose()
      }}
      className="
        m-auto max-h-[90dvh] w-[calc(100%-2rem)]
        max-w-lg overflow-y-auto rounded-xl
        border border-border bg-background
        text-foreground shadow-lg
        backdrop:bg-black/30
      "
    >
      <form onSubmit={handleSubmit}>
        <header className="flex items-start justify-between p-6">
          <div>
            <h2 id="create-study-title" className="text-xl font-semibold">
              {isEditing ? 'Edit Study' : 'Create Study'}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {isEditing
                ? 'Update your study information.'
                : 'Set up a new Virtual Lab study.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close dialog"
            className="rounded-md p-1 text-muted hover:bg-surface"
          >
            <X size={20} />
          </button>
        </header>

        <div className="space-y-5 px-6 pb-6">
          <label className="block text-sm font-medium">
            Study name *
            <input
              name="name"
              defaultValue={study?.name}
              placeholder="Enter study name"
              required
              maxLength={120}
              className={inputStyle}
            />
          </label>

          <label className="block text-sm font-medium">
            Description
            <textarea
              name="description"
              defaultValue={study?.description}
              placeholder="Briefly describe your study"
              rows={3}
              className={inputStyle}
            />
          </label>

          <label className="block text-sm font-medium">
            Research question
            <textarea
              name="researchQuestion"
              defaultValue={study?.researchQuestion}
              placeholder="What are you investigating?"
              rows={2}
              className={inputStyle}
            />
          </label>

          <label className="block text-sm font-medium">
            Hypothesis
            <textarea
              name="hypothesis"
              defaultValue={study?.hypothesis}
              placeholder="What outcome do you predict?"
              rows={2}
              className={inputStyle}
            />
          </label>

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
        </div>

        <footer className="flex justify-end gap-3 border-t border-border px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="
              rounded-lg border border-border
              px-4 py-2 text-sm font-medium
              hover:bg-surface
            "
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="
              rounded-lg bg-primary px-4 py-2
              text-sm font-medium text-white
              hover:bg-primary-hover disabled:opacity-50
            "
          >
            {saving ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Study'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
