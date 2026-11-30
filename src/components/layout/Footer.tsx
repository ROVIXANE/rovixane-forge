import { Link } from 'react-router-dom'
import { Github, BookOpen, ExternalLink } from 'lucide-react'

export function Footer() {
  return (
    <footer className="border-t border-forge-border bg-forge-surface mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Brand */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="w-5 h-5">
                <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
                  <rect x="1" y="1" width="26" height="26" rx="4" stroke="#a8ff00" strokeWidth="1.5" fill="none"/>
                  <circle cx="14" cy="14" r="2" fill="#a8ff00"/>
                  <line x1="14" y1="1" x2="14" y2="6" stroke="#a8ff00" strokeWidth="1.5"/>
                  <line x1="14" y1="22" x2="14" y2="27" stroke="#a8ff00" strokeWidth="1.5"/>
                  <line x1="1" y1="14" x2="6" y2="14" stroke="#a8ff00" strokeWidth="1.5"/>
                  <line x1="22" y1="14" x2="27" y2="14" stroke="#a8ff00" strokeWidth="1.5"/>
                </svg>
              </div>
              <span className="font-mono font-bold text-sm text-forge-text-bright tracking-widest uppercase">
                Rovixane <span className="text-forge-accent">Forge</span>
              </span>
            </div>
            <p className="text-xs text-forge-text-dim leading-relaxed">
              Free online firmware development and compilation platform for ESP8266 and ESP32 microcontrollers.
            </p>
            <p className="text-xs text-forge-accent font-mono mt-2">Code. Compile. Flash.</p>
          </div>

          {/* Links */}
          <div>
            <h4 className="label-forge mb-3">Platform</h4>
            <ul className="space-y-2">
              {[
                { to: '/studio', label: 'Build Studio' },
                { to: '/boards', label: 'Supported Boards' },
                { to: '/docs', label: 'Documentation' },
                { to: '/about', label: 'About' },
              ].map((l) => (
                <li key={l.to}>
                  <Link
                    to={l.to}
                    className="text-sm text-forge-text-dim hover:text-forge-accent transition-colors"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* External */}
          <div>
            <h4 className="label-forge mb-3">Resources</h4>
            <ul className="space-y-2">
              <li>
                <a
                  href="https://github.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-sm text-forge-text-dim hover:text-forge-accent transition-colors"
                >
                  <Github size={13} />
                  GitHub Repository
                  <ExternalLink size={10} />
                </a>
              </li>
              <li>
                <Link
                  to="/docs"
                  className="flex items-center gap-1.5 text-sm text-forge-text-dim hover:text-forge-accent transition-colors"
                >
                  <BookOpen size={13} />
                  Documentation
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-forge-border flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-forge-text-dim">
          <p>© {new Date().getFullYear()} Rovixane Forge. Open Source.</p>
          <p className="font-mono">
            Phase 1 — Foundation
          </p>
        </div>
      </div>
    </footer>
  )
}
