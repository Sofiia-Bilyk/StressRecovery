import { useEffect, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'

import { deleteStudy } from '../storage/studyRepository'
import type { Study } from '../types/study'

interface DeleteStudyDialogProps {
  study: Study
  onClose: () => void
  onDeleted: (id: string) => void
}

export default function DeleteStudyDialog({
  study,
  onClose,
  onDeleted,
}: DeleteStudyDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const dialog = dialogRef.current

    dialog?.showModal()

    return () => dialog?.close()
  }, [])

  async function handleDelete() {
    if (deleting) return

    setDeleting(true)
    setError('')

    try {
      await deleteStudy(study.id)
      onDeleted(study.id)
    } catch {
      setError('Unable to delete the study. Please try again.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="delete-study-title"
      aria-describedby="delete-study-description"
      onCancel={(event) => {
        event.preventDefault()
        if (!deleting) onClose()
      }}
      className="
        m-auto w-[calc(100%-2rem)] max-w-md
        rounded-xl border border-border
        bg-background text-foreground
        shadow-lg backdrop:bg-black/30
      "
    >
      <div className="p-6">
        <div className="mb-4 flex size-10 items-center
          justify-center rounded-lg bg-red-50 text-red-700">
          <Trash2 size={20} />
        </div>

        <h2 id="delete-study-title" className="text-xl font-semibold">
          Delete study?
        </h2>

        <div
          id="delete-study-description"
          className="mt-3 space-y-3 text-sm leading-6 text-muted"
        >
          <p>
            You are about to permanently delete{' '}
            <strong className="break-words text-foreground">
              “{study.name}”
            </strong>.
          </p>

          <p>
            All associated participants, sessions and
            recordings will also be deleted.
          </p>

          <p className="font-medium text-red-700">
            This action cannot be undone.
          </p>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
      </div>

      <footer className="
        flex justify-end gap-3 border-t
        border-border px-6 py-4
      ">
        <button
          type="button"
          onClick={onClose}
          disabled={deleting}
          className="
            rounded-lg border border-border
            px-4 py-2 text-sm font-medium
            hover:bg-surface
          "
        >
          Cancel
        </button>

        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="
            rounded-lg bg-red-700 px-4 py-2
            text-sm font-medium text-white
            hover:bg-red-800 disabled:opacity-50
          "
        >
          {deleting ? 'Deleting…' : 'Delete Study'}
        </button>
      </footer>
    </dialog>
  )
}
