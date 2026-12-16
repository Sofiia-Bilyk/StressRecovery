import { useEffect, useState } from 'react'
import {
  Library,
  ChartNoAxesCombined,
  FlaskConical,
  BookOpen,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'

import Logo from './Logo'

const navigation = [
  { label: 'Study Library', icon: Library },
  { label: 'Analytics Dashboard', icon: ChartNoAxesCombined },
  { label: 'Virtual Lab', icon: FlaskConical },
]

const secondaryNavigation = [
  { label: 'Documentation', icon: BookOpen },
  { label: 'Settings', icon: Settings },
]

interface SidebarProps {
  activePage: string
  onNavigate: (page: string) => void
}

export default function Sidebar({
  activePage,
  onNavigate,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(
    () => window.matchMedia('(max-width: 767px)').matches
  )

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)')

    function handleResize(event: MediaQueryListEvent) {
      setCollapsed(event.matches)
    }

    mediaQuery.addEventListener('change', handleResize)

    return () => {
      mediaQuery.removeEventListener('change', handleResize)
    }
  }, [])

  function renderNavigation(items: typeof navigation) {
    return items.map(({ label, icon: Icon }) => {
      const active = activePage === label

      return (
        <button
          key={label}
          onClick={() => onNavigate(label)}
          aria-label={label}
          aria-current={active ? 'page' : undefined}
          title={collapsed ? label : undefined}
          className={`
            flex w-full items-center gap-3 rounded-lg
            px-3 py-2.5 text-sm font-medium
            transition-colors
            ${collapsed ? 'justify-center' : ''}
            ${active
              ? 'bg-primary-light text-primary'
              : 'text-foreground hover:bg-border/50'
            }
          `}
        >
          <Icon size={19} strokeWidth={1.8} />
          {!collapsed && <span>{label}</span>}
        </button>
      )
    })
  }

  return (
    <aside
      className={`
        sticky top-0 flex h-dvh shrink-0 flex-col
        border-r border-border bg-surface
        transition-[width] duration-200
        motion-reduce:transition-none
        ${collapsed ? 'w-[72px]' : 'w-60'}
      `}
    >
      <div
        className={`
          flex items-center px-4 py-5
          ${collapsed
            ? 'flex-col gap-4'
            : 'justify-between'
          }
        `}
      >
        <div className="flex items-center gap-2">
          <Logo />

          {!collapsed && (
            <span className="text-xl font-semibold tracking-tight">
              BaseLine
            </span>
          )}
        </div>

        <button
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          className="rounded-md p-1 text-muted hover:text-primary"
        >
          {collapsed
            ? <PanelLeftOpen size={18} />
            : <PanelLeftClose size={18} />
          }
        </button>
      </div>

      <nav
        aria-label="Main navigation"
        className="flex flex-1 flex-col gap-1 overflow-y-auto px-3"
      >
        {renderNavigation(navigation)}

        <div className="mt-auto border-t border-border py-4">
          {renderNavigation(secondaryNavigation)}
        </div>
      </nav>
    </aside>
  )
}
