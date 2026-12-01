import { Link } from 'react-router-dom'
import { BookOpen, Cpu, Code2, Hammer, Download, ChevronRight, ExternalLink, Zap } from 'lucide-react'
import { motion } from 'framer-motion'

const DOC_SECTIONS = [
  {
    id: 'getting-started',
    icon: Zap,
    title: 'Getting Started',
    summary: 'Start your first build with Rovixane Forge in under 5 minutes.',
    items: [
      { title: 'Select a Board', desc: 'Choose from the ESP8266 or ESP32 board catalog in Build Studio. Use the searchable dropdown to find your board by name, chip, or FQBN.' },
      { title: 'Write Your Sketch', desc: 'The Monaco Editor opens with an empty main.ino file — no sample code is preloaded, write your own sketch. Multiple files (.ino, .cpp, .h) are supported.' },
      { title: 'Compile Firmware', desc: 'Click "Compile Firmware". Your source will be sent to the GitHub Actions remote compiler (available in Phase 2). No local toolchain needed.' },
      { title: 'Download Binary', desc: 'Once compiled, download the .bin file and flash it using esptool, Arduino IDE, or any other flashing tool.' },
    ],
  },
  {
    id: 'build-studio',
    icon: Code2,
    title: 'Build Studio',
    summary: 'The main workspace for writing, managing, and building your firmware.',
    items: [
      { title: 'Board Selector', desc: 'The searchable board dropdown at the top of the studio. Select your target board to set the compilation target. Clears with the ✕ button.' },
      { title: 'File Tabs', desc: 'Multi-file project support. Click + to add a new file. Remove files with the × on each tab. main.ino is the entry point.' },
      { title: 'Code Editor', desc: 'Monaco Editor with C/C++ syntax highlighting, Arduino keyword completion, and customizable font size, family, and tab width.' },
      { title: 'Library Panel', desc: 'Open via the Library icon in the toolbar. Add library names manually. Standard libraries are automatically resolved by the build system.' },
      { title: 'Upload Source', desc: 'Import .ino, .cpp, .h files directly, or import a full ZIP project. The editor will open the files in tabs.' },
      { title: 'Build Console', desc: 'Open via the Terminal icon or Compile button. Displays build output, warnings, errors, and status messages.' },
    ],
  },
  {
    id: 'boards',
    icon: Cpu,
    title: 'Supported Boards',
    summary: 'ESP8266 and ESP32 family coverage.',
    items: [
      { title: 'Board Families', desc: 'Rovixane Forge v1 supports ESP8266 and all ESP32 sub-families: Classic, S2, S3, C3, C6, H2, P4, and Super Mini variants.' },
      { title: 'FQBN', desc: 'Each board has a Fully Qualified Board Name (FQBN) used by the Arduino compiler. These are shown in the board catalog. Unverified FQBNs are marked.' },
      { title: 'Unverified Boards', desc: 'Some newer variants (ESP32-P4, C6, etc.) have early Arduino core support. These are flagged as "Unverified" — verify FQBN and core version before production use.' },
      { title: 'Board Data', desc: 'The board catalog is data-driven and extendable. Future versions will add more boards and board-specific configuration options.' },
    ],
  },
  {
    id: 'compilation',
    icon: Hammer,
    title: 'Compilation (Phase 2)',
    summary: 'The remote compilation pipeline will be enabled in Phase 2.',
    items: [
      { title: 'GitHub Actions Backend', desc: 'Compilation is handled by GitHub Actions CI. Source files are submitted via API, compiled with the arduino-cli, and artifacts returned.' },
      { title: 'Library Resolution', desc: 'Libraries are automatically resolved by the build system from the Arduino Library Registry. Manual ZIP downloads are not needed for standard libraries.' },
      { title: 'Build Artifacts', desc: 'After successful compilation, .bin, .elf, and .map files are available for download. Direct OTA upload is planned.' },
      { title: 'Phase 1 Status', desc: 'The compilation backend is not connected in Phase 1. Clicking Compile shows a "backend not connected" notice. No fake results are shown.' },
    ],
  },
]

export function DocsPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
      {/* Header */}
      <div className="mb-10">
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-2xl sm:text-3xl font-bold text-forge-text-bright mb-2 flex items-center gap-2"
        >
          <BookOpen className="text-forge-accent" size={24} />
          Documentation
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-forge-text-dim"
        >
          How to use Rovixane Forge — Phase 1 documentation.
        </motion.p>
      </div>

      {/* Quick links */}
      <div className="grid sm:grid-cols-2 gap-3 mb-10">
        {DOC_SECTIONS.map((sec) => (
          <a
            key={sec.id}
            href={`#${sec.id}`}
            className="forge-card p-4 hover:border-forge-accent/40 transition-colors flex items-start gap-3"
          >
            <div className="w-8 h-8 rounded-md bg-forge-accent/10 border border-forge-accent/20 flex items-center justify-center flex-shrink-0">
              <sec.icon size={15} className="text-forge-accent" />
            </div>
            <div>
              <div className="text-sm font-semibold text-forge-text-bright">{sec.title}</div>
              <div className="text-xs text-forge-text-dim mt-0.5 leading-relaxed">{sec.summary}</div>
            </div>
          </a>
        ))}
      </div>

      {/* Sections */}
      <div className="space-y-12">
        {DOC_SECTIONS.map((sec) => (
          <section key={sec.id} id={sec.id} className="scroll-mt-20">
            <div className="flex items-center gap-2 mb-4 pb-3 border-b border-forge-border">
              <sec.icon size={18} className="text-forge-accent" />
              <h2 className="text-lg font-bold text-forge-text-bright">{sec.title}</h2>
            </div>
            <div className="space-y-5">
              {sec.items.map((item) => (
                <div key={item.title}>
                  <h3 className="text-sm font-semibold text-forge-text mb-1 flex items-center gap-1.5">
                    <ChevronRight size={13} className="text-forge-accent" />
                    {item.title}
                  </h3>
                  <p className="text-sm text-forge-text-dim leading-relaxed ml-5">{item.desc}</p>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* External resources */}
      <div className="mt-12 forge-panel p-6">
        <h3 className="text-sm font-semibold text-forge-text-bright mb-4">External Resources</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          {[
            { label: 'Arduino Reference', url: 'https://www.arduino.cc/reference/en/' },
            { label: 'ESP8266 Arduino Core', url: 'https://arduino-esp8266.readthedocs.io/' },
            { label: 'ESP32 Arduino Core', url: 'https://docs.espressif.com/projects/arduino-esp32/' },
            { label: 'Espressif Documentation', url: 'https://docs.espressif.com/' },
            { label: 'Arduino Library Registry', url: 'https://www.arduino.cc/reference/en/libraries/' },
            { label: 'esptool.py', url: 'https://docs.espressif.com/projects/esptool/' },
          ].map((r) => (
            <a
              key={r.url}
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-sm text-forge-text-dim hover:text-forge-accent transition-colors"
            >
              <ExternalLink size={12} />
              {r.label}
            </a>
          ))}
        </div>
      </div>
    </div>
  )
}
