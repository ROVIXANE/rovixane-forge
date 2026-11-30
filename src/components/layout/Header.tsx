import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Menu, X, Cpu, ChevronRight } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

const NAV_LINKS = [
  { to: '/', label: 'Home', exact: true },
  { to: '/studio', label: 'Build Studio' },
  { to: '/boards', label: 'Boards' },
  { to: '/docs', label: 'Docs' },
  { to: '/about', label: 'About' },
]

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const navigate = useNavigate()

  return (
    <header className="sticky top-0 z-50 bg-forge-bg/95 backdrop-blur border-b border-forge-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-14">
          {/* Logo */}
          <Link
            to="/"
            className="flex items-center gap-2.5 group"
            onClick={() => setMobileOpen(false)}
          >
            <div className="w-7 h-7 relative">
              <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
                <rect x="1" y="1" width="26" height="26" rx="4" stroke="#a8ff00" strokeWidth="1.5" fill="none"/>
                <rect x="6" y="6" width="16" height="16" rx="2" fill="#a8ff0010" stroke="#a8ff00" strokeWidth="1"/>
                <circle cx="14" cy="14" r="4" fill="#a8ff00" fillOpacity="0.15"/>
                <circle cx="14" cy="14" r="2" fill="#a8ff00"/>
                <line x1="14" y1="1" x2="14" y2="6" stroke="#a8ff00" strokeWidth="1.5"/>
                <line x1="14" y1="22" x2="14" y2="27" stroke="#a8ff00" strokeWidth="1.5"/>
                <line x1="1" y1="14" x2="6" y2="14" stroke="#a8ff00" strokeWidth="1.5"/>
                <line x1="22" y1="14" x2="27" y2="14" stroke="#a8ff00" strokeWidth="1.5"/>
              </svg>
            </div>
            <div>
              <span className="text-sm font-bold tracking-widest text-forge-text-bright font-mono uppercase">
                Rovixane
              </span>
              <span className="text-sm font-bold tracking-widest text-forge-accent font-mono uppercase">
                {' '}Forge
              </span>
            </div>
          </Link>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-1">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.exact}
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-md text-sm font-medium transition-colors duration-150 ${
                    isActive
                      ? 'text-forge-accent bg-forge-accent/10'
                      : 'text-forge-text-dim hover:text-forge-text hover:bg-forge-panel'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          {/* CTA + mobile toggle */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/studio')}
              className="hidden sm:flex items-center gap-1.5 btn-primary text-xs px-3 py-1.5"
            >
              <Cpu size={13} />
              New Build
            </button>
            <button
              className="md:hidden btn-ghost p-2"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="md:hidden border-t border-forge-border overflow-hidden"
          >
            <nav className="px-4 py-3 space-y-1 bg-forge-surface">
              {NAV_LINKS.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={link.exact}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                      isActive
                        ? 'text-forge-accent bg-forge-accent/10'
                        : 'text-forge-text hover:bg-forge-panel'
                    }`
                  }
                >
                  {link.label}
                  <ChevronRight size={14} className="text-forge-text-dim" />
                </NavLink>
              ))}
              <div className="pt-2 border-t border-forge-border">
                <button
                  onClick={() => { navigate('/studio'); setMobileOpen(false) }}
                  className="w-full btn-primary text-sm"
                >
                  Start New Build
                </button>
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}
