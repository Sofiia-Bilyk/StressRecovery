import {
  Search,
  SlidersHorizontal,
  FolderOpen,
} from 'lucide-react'

import StudyActions from '../components/StudyActions'

const columns = [
  'Study name',
  'Source',
  'Participants',
  'Sessions',
  'Last modified',
]

export default function StudyLibrary() {
  return (
    <div className="mx-auto max-w-[1440px]">
      <header className="mb-8">
        <h1 className="text-[28px] font-semibold tracking-tight">
          Study Library
        </h1>

        <p className="mt-1 text-sm text-muted">
          Manage your studies and physiological recordings.
        </p>
      </header>

      <StudyActions />

      <section className="mt-10">
        <h2 className="mb-4 text-lg font-semibold">
          All studies
        </h2>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search
              size={17}
              aria-hidden="true"
              className="
                absolute top-1/2 left-3
                -translate-y-1/2 text-muted
              "
            />

            <input
              type="search"
              placeholder="Search studies..."
              aria-label="Search studies"
              disabled
              className="
                w-full rounded-lg border border-border
                py-2 pr-3 pl-10 text-sm
                placeholder:text-muted
              "
            />
          </div>

          <button
            disabled
            className="
              flex items-center gap-2 rounded-lg
              border border-border px-4 py-2 text-sm
            "
          >
            <SlidersHorizontal size={16} />
            Filter
          </button>
        </div>

        <div className="overflow-x-auto rounded-panel border border-border">
          <table className="w-full min-w-[680px] text-left">
            <thead className="border-b border-border bg-surface">
              <tr>
                {columns.map((column) => (
                  <th
                    key={column}
                    scope="col"
                    className="px-5 py-3 text-xs font-medium text-muted"
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-6 py-16 text-center"
                >
                  <FolderOpen
                    size={32}
                    strokeWidth={1.5}
                    className="mx-auto mb-3 text-muted"
                  />

                  <p className="text-sm font-medium">
                    No studies yet
                  </p>

                  <p className="mt-1 text-sm text-muted">
                    Your studies will appear here.
                  </p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
