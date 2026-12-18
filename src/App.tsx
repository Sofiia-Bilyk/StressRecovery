import { lazy, Suspense, useRef, useState } from 'react'

import Sidebar from './components/Sidebar'
import StudyLibrary from './pages/StudyLibrary'
import VirtualLab from './pages/VirtualLab'
import {Settings,Documentation} from './research/Resources'
import {appearance} from './research/preferences'
import type { Study } from './types/study'

const AnalyticsDashboard=lazy(()=>import('./pages/AnalyticsDashboard'))
appearance()
export default function App() {
  const [activePage, setActivePage] = useState('Study Library')
  const [activeStudy, setActiveStudy] = useState<Study>()
  const lab = useRef<{ canLeave: () => boolean }>(null)

  function openStudy(study: Study) {
    setActiveStudy(study)
    setActivePage('Analytics Dashboard')
  }

  function updateActiveStudy(study: Study) {
    setActiveStudy((current) =>
      current?.id === study.id ? study : current
    )
  }

  function clearDeletedStudy(id: string) {
    setActiveStudy((current) =>
      current?.id === id ? undefined : current
    )
  }

  const isStudyWorkspace =
    activePage === 'Analytics Dashboard' ||
    activePage === 'Virtual Lab'

  return (
    <div className="flex min-h-dvh bg-background">
      <Sidebar
        activePage={activePage}
        onNavigate={page => {
          if (page !== activePage && (lab.current?.canLeave() ?? true)) setActivePage(page)
        }}
      />

      <main className="min-w-0 flex-1 p-5 md:p-8 xl:p-10">
        {activePage==='Settings'?<Settings/>:activePage==='Documentation'?<Documentation/>:activePage === 'Study Library' ? (
          <StudyLibrary
            activeStudyId={activeStudy?.id}
            onOpenStudy={openStudy}
            onStudyUpdated={updateActiveStudy}
            onStudyDeleted={clearDeletedStudy}
          />
        ) : activePage === 'Virtual Lab' ? (
          <VirtualLab ref={lab} active={activeStudy} onSaved={setActiveStudy} onResults={openStudy} />
        ) : activePage === 'Analytics Dashboard' && activeStudy ? (
          <Suspense fallback={<p>Loading dashboard…</p>}><AnalyticsDashboard
            key={activeStudy.id+activeStudy.updatedAt}
            onUpdated={setActiveStudy}
            study={activeStudy}
            onChangeStudy={() => setActivePage('Study Library')}
          /></Suspense>
        ) : (
          <div className="mx-auto max-w-[1440px]">
            <h1 className="text-[28px] font-semibold tracking-tight">
              {activePage}
            </h1>

            {isStudyWorkspace && (
              <div className="mt-6">
                {activeStudy ? (
                  <div
                    className="
                      flex flex-wrap items-center justify-between
                      gap-4 rounded-panel border border-border
                      bg-surface px-5 py-4
                    "
                  >
                    <div>
                      <p className="text-xs font-medium text-muted">
                        Active study
                      </p>

                      <h2 className="mt-1 text-base font-semibold">
                        {activeStudy.name}
                      </h2>
                    </div>

                    <button
                      onClick={() => setActivePage('Study Library')}
                      className="
                        text-sm font-medium text-primary
                        hover:underline
                      "
                    >
                      Change study
                    </button>
                  </div>
                ) : (
                  <div className="py-20 text-center">
                    <h2 className="text-lg font-semibold">
                      No study selected
                    </h2>

                    <p className="mt-2 text-sm text-muted">
                      Select a study from your library to continue.
                    </p>

                    <button
                      onClick={() => setActivePage('Study Library')}
                      className="
                        mt-5 rounded-lg bg-primary px-4 py-2
                        text-sm font-medium text-white
                        hover:bg-primary-hover
                      "
                    >
                      Open Study Library
                    </button>
                  </div>
                )}
              </div>
            )}

            {(!isStudyWorkspace || activeStudy) && (
              <p className="mt-6 text-sm text-muted">
                This workspace is under development.
              </p>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
