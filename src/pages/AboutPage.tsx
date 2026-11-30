import { Link } from 'react-router-dom'
import { Github, ExternalLink, Cpu, Zap, Code2, Heart } from 'lucide-react'
import { motion } from 'framer-motion'
import { ForgeEngine } from '../components/forge/ForgeEngine'
import { ForgeAnimationPreview } from '../components/forge/ForgeAnimationPreview'
import { BOARDS } from '../data/boards'

const PHASES = [
  { number: '01', title: 'Foundation', status: 'current', desc: 'React + TypeScript frontend, board catalog, Monaco Editor, Build Studio UI, Forge animation framework.' },
  { number: '02', title: 'Compilation Backend', status: 'upcoming', desc: 'GitHub Actions remote compiler integration, build API, real compilation pipeline, firmware download.' },
  { number: '03', title: 'Project Management', status: 'planned', desc: 'Local project save/open via IndexedDB, ZIP export, project templates.' },
  { number: '04', title: 'Advanced Features', status: 'planned', desc: 'OTA flash from browser, library search UI, board profiles, build history.' },
]

export function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
      {/* Header */}
      <div className="mb-10 flex flex-col md:flex-row gap-8 items-start">
        <div className="flex-1">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <h1 className="text-2xl sm:text-3xl font-bold text-forge-text-bright mb-2 flex items-center gap-2">
              <Cpu className="text-forge-accent" size={24} />
              About Rovixane Forge
            </h1>
            <p className="text-forge-accent font-mono text-sm mb-4">Code. Compile. Flash.</p>
            <p className="text-forge-text-dim leading-relaxed mb-4">
              Rovixane Forge is a free, open-source, online firmware development and compilation platform for <strong className="text-forge-text">ESP8266 and ESP32</strong> microcontrollers.
            </p>
            <p className="text-forge-text-dim leading-relaxed">
              The goal is to make firmware development accessible without requiring a local Arduino IDE installation, toolchain setup, or manual library management. Write code in your browser, compile remotely, and download the binary.
            </p>
          </motion.div>
        </div>
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.2 }}
          className="flex-shrink-0"
        >
          <ForgeEngine state="idle" size={140} />
        </motion.div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4 mb-10">
        {[
          { value: `${BOARDS.length}+`, label: 'Boards' },
          { value: 'Free', label: 'Forever' },
          { value: 'Open', label: 'Source' },
        ].map((s) => (
          <div key={s.label} className="forge-panel p-4 text-center">
            <div className="text-2xl font-black font-mono text-forge-accent">{s.value}</div>
            <div className="text-xs text-forge-text-dim mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Forge Animation Preview */}
      <div className="mb-10">
        <h2 className="text-lg font-bold text-forge-text-bright mb-4">Forge Engine Animations</h2>
        <ForgeAnimationPreview />
      </div>

      {/* Tech stack */}
      <div className="mb-10">
        <h2 className="text-lg font-bold text-forge-text-bright mb-4">Technology Stack</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          {[
            { name: 'React 18', desc: 'UI framework' },
            { name: 'TypeScript', desc: 'Type safety' },
            { name: 'Vite', desc: 'Build tooling' },
            { name: 'Tailwind CSS', desc: 'Styling' },
            { name: 'Monaco Editor', desc: 'Code editor (VS Code engine)' },
            { name: 'Framer Motion', desc: 'Animations' },
            { name: 'Zustand', desc: 'State management' },
            { name: 'React Router', desc: 'Navigation' },
            { name: 'JSZip', desc: 'ZIP import/export' },
            { name: 'IndexedDB (idb)', desc: 'Local project storage (Phase 3)' },
            { name: 'GitHub Actions', desc: 'Remote compilation (Phase 2)' },
          ].map((t) => (
            <div key={t.name} className="flex items-center gap-2 px-3 py-2 forge-card">
              <span className="w-1.5 h-1.5 rounded-full bg-forge-accent flex-shrink-0" />
              <span className="text-sm font-medium text-forge-text-bright">{t.name}</span>
              <span className="text-xs text-forge-text-dim ml-auto">{t.desc}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Roadmap */}
      <div className="mb-10">
        <h2 className="text-lg font-bold text-forge-text-bright mb-4">Development Roadmap</h2>
        <div className="space-y-3">
          {PHASES.map((phase) => (
            <div
              key={phase.number}
              className={`forge-card p-4 ${
                phase.status === 'current' ? 'border-forge-accent/40' : ''
              }`}
            >
              <div className="flex items-center gap-3 mb-1.5">
                <span className="text-xs font-mono text-forge-text-dim">Phase {phase.number}</span>
                <h3 className="text-sm font-semibold text-forge-text-bright">{phase.title}</h3>
                <span
                  className={`ml-auto text-xs px-2 py-0.5 rounded-full border ${
                    phase.status === 'current'
                      ? 'bg-forge-accent/10 text-forge-accent border-forge-accent/30'
                      : phase.status === 'upcoming'
                      ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                      : 'bg-forge-muted/10 text-forge-text-dim border-forge-border'
                  }`}
                >
                  {phase.status === 'current' ? '✓ Current' : phase.status === 'upcoming' ? 'Upcoming' : 'Planned'}
                </span>
              </div>
              <p className="text-xs text-forge-text-dim leading-relaxed">{phase.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Links */}
      <div className="forge-panel p-6 flex flex-col sm:flex-row items-center gap-4">
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-forge-text-bright mb-1">Open Source</h3>
          <p className="text-xs text-forge-text-dim">
            Rovixane Forge is free and open source. Contributions welcome.
          </p>
        </div>
        <div className="flex gap-3">
          <a
            href="https://github.com"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary flex items-center gap-1.5"
          >
            <Github size={14} />
            GitHub
            <ExternalLink size={11} />
          </a>
          <Link to="/docs" className="btn-primary flex items-center gap-1.5">
            <Code2 size={14} />
            Docs
          </Link>
        </div>
      </div>

      <div className="mt-6 text-center text-xs text-forge-text-dim flex items-center justify-center gap-1">
        Made with <Heart size={11} className="text-forge-accent" /> for the ESP community
      </div>
    </div>
  )
}
