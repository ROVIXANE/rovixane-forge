import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Cpu,
  Zap,
  Download,
  Code2,
  Library,
  GitBranch,
  Layers,
  ArrowRight,
  ChevronRight,
  Wifi,
  Bluetooth,
  Shield,
  BookOpen,
} from 'lucide-react'
import { ForgeEngine } from '../components/forge/ForgeEngine'
import { BOARDS } from '../data/boards'

const FEATURES = [
  {
    icon: Code2,
    title: 'Monaco Editor',
    desc: 'Professional-grade code editor with Arduino C/C++ syntax highlighting, autocomplete, and error markers.',
  },
  {
    icon: Cpu,
    title: 'Multi-Board Support',
    desc: 'ESP8266, ESP32, ESP32-S2, S3, C3, C6, H2, P4 and more. Data-driven board catalog.',
  },
  {
    icon: Library,
    title: 'Automatic Libraries',
    desc: 'Automatic library resolution by the remote build system. No manual ZIP downloads needed.',
  },
  {
    icon: GitBranch,
    title: 'GitHub Actions Backend',
    desc: 'Remote compilation using GitHub Actions CI. No local toolchain installation required.',
  },
  {
    icon: Download,
    title: 'Direct Downloads',
    desc: 'Download compiled .bin firmware files directly for OTA or manual flashing.',
  },
  {
    icon: Layers,
    title: 'Multi-File Projects',
    desc: 'Organize your sketch across multiple .ino, .cpp, and .h files. ZIP import/export support.',
  },
]

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Select Your Board',
    desc: 'Choose from our catalog of ESP8266 and ESP32 family boards.',
  },
  {
    step: '02',
    title: 'Write Your Code',
    desc: 'Use the Monaco Editor with C/C++ syntax support directly in your browser.',
  },
  {
    step: '03',
    title: 'Compile Remotely',
    desc: 'Your source is compiled on GitHub Actions — no local toolchain needed.',
  },
  {
    step: '04',
    title: 'Download & Flash',
    desc: 'Download the .bin firmware and flash it via your preferred tool.',
  },
]

const popularBoards = BOARDS.filter((b) => b.popular).slice(0, 6)

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: (i = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, delay: i * 0.08, ease: 'easeOut' },
  }),
}

export function HomePage() {
  const navigate = useNavigate()

  return (
    <div className="bg-forge-bg">
      {/* Hero */}
      <section className="relative overflow-hidden pt-16 pb-20 md:pt-24 md:pb-28">
        {/* Background decorations */}
        <div className="absolute inset-0 bg-circuit opacity-50 pointer-events-none" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-forge-accent/3 rounded-full blur-3xl pointer-events-none" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            {/* Left: Text */}
            <div>
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4 }}
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-forge-accent/30 bg-forge-accent/5 text-forge-accent text-xs font-mono font-medium mb-6"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-forge-accent animate-pulse" />
                Free & Open Source
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.1 }}
                className="text-4xl sm:text-5xl lg:text-6xl font-bold text-forge-text-bright leading-tight mb-4"
              >
                Forge Your{' '}
                <span className="text-gradient-accent">Firmware.</span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.2 }}
                className="text-base sm:text-lg text-forge-text-dim leading-relaxed mb-8 max-w-lg"
              >
                Write Arduino C/C++ code for <strong className="text-forge-text">ESP8266 and ESP32</strong> in your browser. Compile remotely using GitHub Actions. Download firmware binaries instantly — no IDE or toolchain required.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.3 }}
                className="flex flex-col sm:flex-row gap-3"
              >
                <button
                  onClick={() => navigate('/studio')}
                  className="btn-primary flex items-center justify-center gap-2 py-3 px-6 text-sm"
                >
                  <Zap size={16} />
                  Start New Build
                  <ArrowRight size={14} />
                </button>
                <Link
                  to="/boards"
                  className="btn-secondary flex items-center justify-center gap-2 py-3 px-6 text-sm"
                >
                  <Cpu size={16} />
                  Explore Supported Boards
                </Link>
              </motion.div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.5, delay: 0.5 }}
                className="flex items-center gap-6 mt-8 pt-6 border-t border-forge-border"
              >
                <div className="text-center">
                  <div className="text-xl font-bold text-forge-accent font-mono">{BOARDS.length}+</div>
                  <div className="text-xs text-forge-text-dim">Boards</div>
                </div>
                <div className="w-px h-8 bg-forge-border" />
                <div className="text-center">
                  <div className="text-xl font-bold text-forge-accent font-mono">Free</div>
                  <div className="text-xs text-forge-text-dim">Forever</div>
                </div>
                <div className="w-px h-8 bg-forge-border" />
                <div className="text-center">
                  <div className="text-xl font-bold text-forge-accent font-mono">0</div>
                  <div className="text-xs text-forge-text-dim">Install needed</div>
                </div>
              </motion.div>
            </div>

            {/* Right: Forge Engine Animation */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="flex justify-center lg:justify-end"
            >
              <div className="relative">
                <div className="absolute inset-0 bg-forge-accent/5 rounded-full blur-3xl" />
                <ForgeEngine state="idle" size={220} />
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Board family cards */}
      <section className="py-16 border-t border-forge-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            className="text-center mb-10"
          >
            <motion.h2 variants={fadeUp} className="text-2xl sm:text-3xl font-bold text-forge-text-bright mb-2">
              Supported Chip Families
            </motion.h2>
            <motion.p variants={fadeUp} custom={1} className="text-forge-text-dim">
              ESP8266 and ESP32 ecosystem support, with a data-driven board catalog.
            </motion.p>
          </motion.div>

          <div className="grid md:grid-cols-2 gap-6">
            {/* ESP8266 card */}
            <motion.div
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={fadeUp}
              className="forge-card p-6 hover:border-forge-accent/40 transition-colors group"
            >
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="text-lg font-bold text-forge-text-bright font-mono">ESP8266</h3>
                  <p className="text-xs text-forge-text-dim mt-1">Tensilica L106 · Single-core · 80/160 MHz</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Wifi size={14} className="text-forge-accent" />
                  <span className="text-xs text-forge-accent font-mono">WiFi</span>
                </div>
              </div>
              <p className="text-sm text-forge-text-dim mb-4">
                The classic WiFi-capable microcontroller. Perfect for IoT projects. NodeMCU, D1 Mini, HUZZAH and more.
              </p>
              <div className="flex items-center justify-between">
                <div className="text-xs text-forge-text-dim">
                  {BOARDS.filter((b) => b.family === 'ESP8266').length} boards
                </div>
                <Link to="/boards" className="flex items-center gap-1 text-xs text-forge-accent hover:underline">
                  View boards <ChevronRight size={12} />
                </Link>
              </div>
            </motion.div>

            {/* ESP32 card */}
            <motion.div
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={fadeUp}
              custom={1}
              className="forge-card p-6 hover:border-forge-accent/40 transition-colors group"
            >
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="text-lg font-bold text-forge-text-bright font-mono">ESP32 Family</h3>
                  <p className="text-xs text-forge-text-dim mt-1">Xtensa LX6/LX7 · RISC-V · 160–240+ MHz</p>
                </div>
                <div className="flex items-center gap-2">
                  <Wifi size={14} className="text-forge-accent" />
                  <Bluetooth size={14} className="text-forge-accent" />
                  <span className="text-xs text-forge-accent font-mono">WiFi+BT</span>
                </div>
              </div>
              <p className="text-sm text-forge-text-dim mb-4">
                Dual-core powerhouse family. ESP32, S2, S3, C3, C6, H2, P4. WiFi 6, Zigbee, Thread, Matter support depending on variant.
              </p>
              <div className="flex items-center justify-between">
                <div className="text-xs text-forge-text-dim">
                  {BOARDS.filter((b) => b.family === 'ESP32').length} boards across {new Set(BOARDS.filter(b => b.family === 'ESP32').map(b => b.category)).size} categories
                </div>
                <Link to="/boards" className="flex items-center gap-1 text-xs text-forge-accent hover:underline">
                  View boards <ChevronRight size={12} />
                </Link>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Popular boards */}
      <section className="py-16 bg-forge-surface/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            className="flex items-center justify-between mb-8"
          >
            <motion.h2 variants={fadeUp} className="text-xl font-bold text-forge-text-bright">
              Popular Boards
            </motion.h2>
            <Link to="/boards" className="flex items-center gap-1 text-sm text-forge-accent hover:underline">
              All boards <ArrowRight size={14} />
            </Link>
          </motion.div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {popularBoards.map((board, i) => (
              <motion.div
                key={board.id}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                variants={fadeUp}
                custom={i}
                className="forge-card p-4 hover:border-forge-accent/40 transition-colors cursor-pointer"
                onClick={() => navigate('/studio')}
              >
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h4 className="text-sm font-semibold text-forge-text-bright">{board.name}</h4>
                    <span className="text-xs text-forge-text-dim font-mono">{board.chip}</span>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded font-mono ${
                    board.family === 'ESP8266'
                      ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                      : 'bg-forge-accent/10 text-forge-accent border border-forge-accent/20'
                  }`}>
                    {board.family}
                  </span>
                </div>
                <p className="text-xs text-forge-text-dim line-clamp-2 mb-3">{board.description}</p>
                <div className="flex items-center gap-3 text-xs text-forge-text-dim">
                  <span>{board.flashMB} MB flash</span>
                  <span>{board.ramKB} KB RAM</span>
                  {board.wifi && <Wifi size={11} className="text-forge-accent" />}
                  {board.bluetooth && <Bluetooth size={11} className="text-forge-accent" />}
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            className="text-center mb-12"
          >
            <motion.h2 variants={fadeUp} className="text-2xl sm:text-3xl font-bold text-forge-text-bright mb-2">
              Everything You Need
            </motion.h2>
            <motion.p variants={fadeUp} custom={1} className="text-forge-text-dim max-w-xl mx-auto">
              A complete online firmware development environment built for ESP microcontrollers.
            </motion.p>
          </motion.div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((f, i) => (
              <motion.div
                key={f.title}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                variants={fadeUp}
                custom={i}
                className="forge-panel p-5"
              >
                <div className="w-8 h-8 rounded-md bg-forge-accent/10 border border-forge-accent/20 flex items-center justify-center mb-3">
                  <f.icon size={16} className="text-forge-accent" />
                </div>
                <h3 className="text-sm font-semibold text-forge-text-bright mb-1.5">{f.title}</h3>
                <p className="text-xs text-forge-text-dim leading-relaxed">{f.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-16 border-t border-forge-border bg-forge-surface/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            className="text-center mb-12"
          >
            <motion.h2 variants={fadeUp} className="text-2xl sm:text-3xl font-bold text-forge-text-bright mb-2">
              How It Works
            </motion.h2>
            <motion.p variants={fadeUp} custom={1} className="text-forge-text-dim">
              Firmware development without the setup pain.
            </motion.p>
          </motion.div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {HOW_IT_WORKS.map((step, i) => (
              <motion.div
                key={step.step}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                variants={fadeUp}
                custom={i}
                className="relative"
              >
                <div className="text-3xl font-black font-mono text-forge-accent/20 mb-3">{step.step}</div>
                <h3 className="text-sm font-semibold text-forge-text-bright mb-2">{step.title}</h3>
                <p className="text-xs text-forge-text-dim leading-relaxed">{step.desc}</p>
                {i < HOW_IT_WORKS.length - 1 && (
                  <div className="hidden lg:block absolute top-6 right-0 translate-x-1/2 text-forge-muted">
                    <ChevronRight size={16} />
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 text-center">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
          >
            <motion.h2
              variants={fadeUp}
              className="text-2xl sm:text-3xl font-bold text-forge-text-bright mb-3"
            >
              Ready to forge your firmware?
            </motion.h2>
            <motion.p variants={fadeUp} custom={1} className="text-forge-text-dim mb-8">
              No sign-up required. Free forever. Open source.
            </motion.p>
            <motion.div variants={fadeUp} custom={2} className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                onClick={() => navigate('/studio')}
                className="btn-primary py-3 px-8 text-sm flex items-center justify-center gap-2"
              >
                <Zap size={16} />
                Open Build Studio
              </button>
              <Link to="/docs" className="btn-secondary py-3 px-8 text-sm flex items-center justify-center gap-2">
                <BookOpen size={16} />
                Read Docs
              </Link>
            </motion.div>
          </motion.div>
        </div>
      </section>
    </div>
  )
}
