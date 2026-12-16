import { useState } from 'react'

import Sidebar from './components/Sidebar'
import StudyLibrary from './pages/StudyLibrary'

export default function App() {
  const [activePage, setActivePage] = useState('Study Library')

  return (
    <div className="flex min-h-dvh bg-background">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
      />

      <main className="min-w-0 flex-1 p-5 md:p-8 xl:p-10">
        {activePage === 'Study Library' ? (
          <StudyLibrary />
        ) : (
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight">
              {activePage}
            </h1>

            <p className="mt-2 text-sm text-muted">
              This workspace is under development.
            </p>
          </div>
        )}
      </main>
    </div>
  )
}
