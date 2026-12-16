import {
  Plus,
  Upload,
  Database,
} from 'lucide-react'

const actions = [
  {
    title: 'Create Study',
    description: 'Configure a new Virtual Lab experiment.',
    icon: Plus,
  },
  {
    title: 'Import Dataset',
    description: 'Upload existing physiological recordings.',
    icon: Upload,
  },
  {
    title: 'Explore Example Study',
    description: 'Explore a published research dataset.',
    icon: Database,
  },
]

interface StudyActionsProps {
  onCreate: () => void
}

export default function StudyActions({
  onCreate,
}: StudyActionsProps) {
  return (
    <section
      aria-label="Study actions"
      className="grid grid-cols-1 gap-4 lg:grid-cols-3"
    >
      {actions.map(({ title, description, icon: Icon }) => (
        <button
          key={title}
          disabled={title !== 'Create Study'}
          onClick={title === 'Create Study' ? onCreate : undefined}
          className="
            flex flex-col items-start
            rounded-panel border border-border
            bg-background p-5 text-left
            transition-colors
            enabled:hover:border-primary
            enabled:hover:bg-primary-light/40
            disabled:cursor-not-allowed
          "
        >
          <div
            className="
              mb-4 flex size-10 items-center justify-center
              rounded-lg bg-primary-light text-primary
            "
          >
            <Icon size={21} strokeWidth={1.8} />
          </div>

          <h2 className="text-base font-semibold">
            {title}
          </h2>

          <p className="mt-1 text-sm leading-5 text-muted">
            {description}
          </p>
        </button>
      ))}
    </section>
  )
}
