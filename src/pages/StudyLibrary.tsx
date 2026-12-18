import { lazy, Suspense, useEffect, useState } from 'react'
const Import=lazy(()=>import('../research/Import'))
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  FolderOpen,
  Pencil,
  Trash2,
} from 'lucide-react'

import StudyActions from '../components/StudyActions'
import StudyDialog from '../components/StudyDialog'
import DeleteStudyDialog from '../components/DeleteStudyDialog'
import { getAllStudies } from '../storage/studyRepository'
import { loadExampleStudy } from '../storage/exampleRepository'
import type { Study } from '../types/study'

const columns = [
  { key: 'name', label: 'Study name' },
  { key: 'source', label: 'Source' },
  { key: 'participants', label: 'Participants' },
  { key: 'status', label: 'Status' },
  { key: 'updatedAt', label: 'Last modified' },
] as const

type SortKey = typeof columns[number]['key']
type SortDirection = 'asc' | 'desc'

interface StudyLibraryProps {
  activeStudyId?: string
  onOpenStudy: (study: Study) => void
  onStudyUpdated: (study: Study) => void
  onStudyDeleted: (id: string) => void
}

export default function StudyLibrary({
  activeStudyId,
  onOpenStudy,
  onStudyUpdated,
  onStudyDeleted,
}: StudyLibraryProps) {
  const [studies, setStudies] = useState<Study[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)
  const [importing,setImporting]=useState(false)
  const [editingStudy, setEditingStudy] = useState<Study>()
  const [deletingStudy, setDeletingStudy] = useState<Study>()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [loadingExample, setLoadingExample] = useState(false)
  const [exampleError, setExampleError] = useState('')
  const [search, setSearch] = useState('')
  const [source, setSource] = useState('all')
  const [status, setStatus] = useState('all')
  const [sortKey, setSortKey] = useState<SortKey>('updatedAt')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')

  async function handleExploreExample() {
    if (loadingExample) return

    setLoadingExample(true)
    setExampleError('')

    try {
      const study = await loadExampleStudy()
      onOpenStudy(study)
    } catch (error) {
      setExampleError('Unable to load the example study. '+(error instanceof Error ? error.message : 'Check browser storage.'))
    } finally {
      setLoadingExample(false)
    }
  }

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDirection((current) => current === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(key)
      setSortDirection(key === 'updatedAt' ? 'desc' : 'asc')
    }
  }

  const query = search.trim().toLowerCase()

  const visibleStudies = studies
    .filter((study) => {
      const matchesSearch =
        study.name.toLowerCase().includes(query) ||
        study.description.toLowerCase().includes(query)

      const matchesSource = source === 'all' || study.source === source
      const matchesStatus = status === 'all' || study.status === status

      return matchesSearch && matchesSource && matchesStatus
    })
    .sort((a, b) => {
      let comparison: number

      if (sortKey === 'participants') {
        comparison = a.participants.length - b.participants.length
      } else if (sortKey === 'updatedAt') {
        comparison = Date.parse(a.updatedAt) - Date.parse(b.updatedAt)
      } else {
        comparison = a[sortKey].localeCompare(b[sortKey], undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      }

      return sortDirection === 'asc' ? comparison : -comparison
    })

  useEffect(() => {
    let active = true

    getAllStudies()
      .then((records) => {
        if (active) setStudies(records)
      })
      .catch(() => {
        if (active) setLoadError('Unable to load studies.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  function handleStudyDeleted(id: string) {
    setStudies((previous) =>
      previous.filter((study) => study.id !== id)
    )

    onStudyDeleted(id)
    setDeletingStudy(undefined)
  }

  function handleStudySaved(savedStudy: Study) {
    setStudies((previous) => [
      savedStudy,
      ...previous.filter((study) => study.id !== savedStudy.id),
    ])
    onStudyUpdated(savedStudy)
    closeDialog()
  }

  function closeDialog() {
    setDialogOpen(false)
    setEditingStudy(undefined)
  }

  function openEditDialog(study: Study) {
    setEditingStudy(study)
    setDialogOpen(true)
  }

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

      {!loading && !loadError && (
        <StudyActions
          onImport={()=>setImporting(true)}
          onCreate={() => setDialogOpen(true)}
          onExplore={handleExploreExample}
          loadingExample={loadingExample}
        />
      )}

      {importing&&<Suspense fallback={<p>Loading importer…</p>}><Import studies={studies} close={()=>setImporting(false)}
        done={study=>{setImporting(false);handleStudySaved(study);onOpenStudy(study)}}/></Suspense>}
      {exampleError && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {exampleError}
        </p>
      )}

      {dialogOpen && (
        <StudyDialog
          study={editingStudy}
          onClose={closeDialog}
          onSaved={handleStudySaved}
        />
      )}

      {deletingStudy && (
        <DeleteStudyDialog
          study={deletingStudy}
          onClose={() => setDeletingStudy(undefined)}
          onDeleted={handleStudyDeleted}
        />
      )}

      <section className="mt-10">
        <h2 className="mb-4 text-lg font-semibold">
          All studies
          <span className="ml-2 text-sm font-normal text-muted">
            ({visibleStudies.length})
          </span>
        </h2>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-48 flex-1">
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
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search studies..."
              aria-label="Search studies"
              className="
                w-full rounded-lg border border-border
                py-2 pr-3 pl-10 text-sm
                placeholder:text-muted
              "
            />
          </div>

          <select
            value={source}
            onChange={(event) => setSource(event.target.value)}
            aria-label="Filter by source"
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
          >
            <option value="all">All sources</option>
            <option value="virtual-lab">Virtual Lab</option>
            <option value="imported">Imported</option>
            <option value="example">Example</option>
            <option value="simulated">Simulated</option>
          </select>

          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label="Filter by status"
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
          >
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-panel border border-border">
          <table className="w-full min-w-[680px] text-left">
            <thead className="border-b border-border bg-surface">
              <tr>
                {columns.map(({ key, label }) => {
                  const active = sortKey === key
                  const Icon = !active
                    ? ArrowUpDown
                    : sortDirection === 'asc' ? ArrowUp : ArrowDown

                  return (
                    <th
                      key={key}
                      scope="col"
                      aria-sort={active
                        ? sortDirection === 'asc' ? 'ascending' : 'descending'
                        : 'none'}
                      className="px-5 py-3 text-xs font-medium"
                    >
                      <button
                        onClick={() => handleSort(key)}
                        className={`
                          flex items-center gap-2 whitespace-nowrap
                          hover:text-primary
                          ${active ? 'text-primary' : 'text-muted'}
                        `}
                      >
                        {label}
                        <Icon size={14} />
                      </button>
                    </th>
                  )
                })}
                <th scope="col" className="px-5 py-3 text-xs font-medium text-muted">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {loading || loadError ? (
                <tr>
                  <td colSpan={columns.length + 1} className="px-5 py-12 text-center text-sm text-muted">
                    {loadError || 'Loading studies…'}
                  </td>
                </tr>
              ) : visibleStudies.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length + 1}
                    className="px-6 py-16 text-center"
                  >
                    <FolderOpen
                      size={32}
                      strokeWidth={1.5}
                      className="mx-auto mb-3 text-muted"
                    />

                    <p className="text-sm font-medium">
                      {studies.length === 0 ? 'No studies yet' : 'No matching studies'}
                    </p>

                    <p className="mt-1 text-sm text-muted">
                      {studies.length === 0
                        ? 'Create your first study to get started.'
                        : 'Try adjusting your search or filters.'}
                    </p>
                  </td>
                </tr>
              ) : (
                visibleStudies.map((study) => (
                  <tr
                    key={study.id}
                    className={`
                      text-sm transition-colors
                      ${activeStudyId === study.id
                        ? 'bg-primary-light'
                        : 'hover:bg-surface'
                      }
                    `}
                  >
                    <td className="max-w-xs px-5 py-4">
                      <button
                        type="button"
                        onClick={() => onOpenStudy(study)}
                        className="
                          text-left font-medium break-words
                          text-primary hover:underline
                        "
                      >
                        {study.name}
                      </button>
                      {study.description && (
                        <p className="mt-1 line-clamp-1 text-xs text-muted">
                          {study.description}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4 capitalize">
                      {study.source === 'virtual-lab' ? 'Virtual Lab' : study.source}
                    </td>
                    <td className="measurement px-5 py-4">
                      {study.participants.length}
                    </td>
                    <td className="px-5 py-4">
                      <span className="rounded-md bg-surface px-2 py-1 text-xs font-medium text-muted capitalize">
                        {study.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-muted">
                      {new Date(study.updatedAt).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-4">
                      <button
                        type="button"
                        onClick={() => openEditDialog(study)}
                        aria-label={`Edit ${study.name}`}
                        title="Edit study"
                        className="
                          rounded-md p-2 text-muted
                          transition-colors
                          hover:bg-primary-light hover:text-primary
                        "
                      >
                        <Pencil size={16} strokeWidth={1.8} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingStudy(study)}
                        aria-label={`Delete ${study.name}`}
                        title="Delete study"
                        className="
                          rounded-md p-2 text-muted
                          transition-colors
                          hover:bg-red-50 hover:text-red-700
                        "
                      >
                        <Trash2 size={16} strokeWidth={1.8} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {studies.some((study) => study.source === 'example') && (
          <p className="mt-4 text-xs leading-5 text-muted">
            Example data provided by{' '}
            <a
              href="https://doi.org/10.13026/x3vc-p627"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              Roy & Nuamah (2026), PhysioNet
            </a>
            {' · '}
            <a
              href="https://opendatacommons.org/licenses/odbl/1-0/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              ODbL 1.0
            </a>
          </p>
        )}
      </section>
    </div>
  )
}
