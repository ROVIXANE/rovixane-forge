# Rovixane Forge

> **Code. Compile. Flash.**  
> A free, open-source online firmware development and compilation platform for ESP8266 and ESP32 microcontrollers.

---

## ⚡ What is Rovixane Forge?

**Rovixane Forge** removes the barriers to ESP firmware development. Users can:

1. **Select an ESP8266 or ESP32 board** from a rich, data-driven catalog with authentic FQBN values.
2. **Write or upload Arduino C/C++ source code** using the Monaco Editor right in the browser.
3. **Compile remotely using GitHub Actions** without installing the Arduino IDE, Python, or local compilers.
4. **Download resulting firmware binaries** ready for flashing via OTA or USB.

---

## 🎯 Phase 1: Project Foundation (Current)

Phase 1 establishes the production-quality frontend architecture and design language:

- **Graphite & Electric Lime Accent Theme**: High-contrast, dark-mode engineering tool aesthetic.
- **Home Page**: Hero section, chip family cards, interactive feature highlights, and workflow overview.
- **Build Studio**:
  - Searchable board selector with family filtering (ESP8266 / ESP32).
  - Multi-file tab manager with `main.ino` default file and file creation/deletion.
  - Full-featured Monaco Code Editor with custom theme, C/C++ syntax highlighting, and Arduino keyword completion.
  - Source file and ZIP project import capability via JSZip.
  - Library management panel built on the principle of automatic dependency resolution.
  - Build Console panel with timestamped, level-based log streaming.
  - Clear, honest coming-soon / backend-not-connected state when "Compile" is triggered (no fake compiler output).
- **Supported Boards Catalog**:
  - Filterable by family (ESP8266, ESP32) and category (ESP8266, ESP32 Classic, S2, S3, C3, C6, H2, P4, Super Mini).
  - Search by name, chip, FQBN, or tags.
  - Specifications include CPU clock, cores, flash size, RAM, connectivity (WiFi, BLE, native USB), and verification status.
  - Unverified newer variants (e.g. ESP32-P4, C6 Super Mini) are transparently marked with verification notes.
- **Forge Animation Framework**:
  - SVG and Framer Motion based "Forge Engine" visualization.
  - Distinct visual states: *Idle*, *Power Activation*, *Source Analysis*, *Dependency Resolution*, *Compilation*, *Success*, and *Failure*.
  - Full animation preview panel available in the UI without faking builds.
  - Respects `prefers-reduced-motion`.
- **Documentation & About Pages**: Comprehensive platform guides and project roadmap.
- **Settings Store**: Local preferences for font size, font family, tab size, line numbers, word wrap, minimap, and reduced motion.

---

## 🛠️ Technology Stack

- **Framework**: [React 18](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- **Build Tool**: [Vite 5](https://vitejs.dev/)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/)
- **Code Editor**: [@monaco-editor/react](https://github.com/suren-at90/monaco-react)
- **Icons**: [Lucide React](https://lucide.dev/)
- **Animations**: [Framer Motion](https://www.framer.com/motion/)
- **State Management**: [Zustand](https://github.com/pmndrs/zustand)
- **Archive Handling**: [JSZip](https://stuk.github.io/jszip/)
- **Routing**: [React Router DOM v6](https://reactrouter.com/)

---

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+ recommended)
- [pnpm](https://pnpm.io/) (v9+)

### Installation

```bash
# Clone the repository
git clone https://github.com/rovixane/rovixane-forge.git
cd rovixane-forge

# Install dependencies
pnpm install

# Approve build scripts for native dependencies (esbuild) if prompted
pnpm approve-builds --all
```

### Development Server

```bash
pnpm dev
```

Visit `http://localhost:5173` in your browser.

### Production Build

```bash
# Type check and bundle
pnpm build

# Preview production build locally
pnpm preview
```

---

## 📁 Project Architecture

```
rovixane-forge/
├── public/                 # Static assets (favicons, manifest)
├── src/
│   ├── components/
│   │   ├── forge/          # Forge Engine animation & preview components
│   │   │   ├── ForgeEngine.tsx
│   │   │   └── ForgeAnimationPreview.tsx
│   │   ├── layout/         # Header, Footer, and Layout shell
│   │   │   ├── Header.tsx
│   │   │   ├── Footer.tsx
│   │   └── studio/         # Build Studio sub-components
│   │       ├── BoardSelector.tsx
│   │       ├── BuildConsole.tsx
│   │       ├── CodeEditor.tsx
│   │       ├── FileTabBar.tsx
│   │       ├── LibraryPanel.tsx
│   │       ├── SourceUpload.tsx
│   │       └── StudioSettings.tsx
│   ├── data/
│   │   └── boards.ts       # Data-driven ESP8266 & ESP32 board catalog
│   ├── pages/              # Application views
│   │   ├── AboutPage.tsx
│   │   ├── BoardsPage.tsx
│   │   ├── DocsPage.tsx
│   │   ├── HomePage.tsx
│   │   └── StudioPage.tsx
│   ├── stores/             # Zustand state management
│   │   ├── settingsStore.ts
│   │   └── studioStore.ts
│   ├── types/              # TypeScript interfaces & types
│   │   └── index.ts
│   ├── utils/              # Utility functions
│   │   └── nanoid.ts
│   ├── App.tsx             # Root router & page composition
│   ├── index.css           # Tailwind base, utilities, & custom classes
│   └── main.tsx            # Application entry point
├── index.html              # HTML template
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── tsconfig.json
└── vite.config.ts
```

---

## 🗺️ Roadmap

| Phase | Milestone | Description | Status |
|:---:|:---|:---|:---:|
| **1** | **Project Foundation** | Complete responsive UI, Monaco editor, board catalog, Forge animation engine, settings | **Completed** |
| **2** | **Compilation Backend** | GitHub Actions remote build pipeline, real-time log streaming, firmware `.bin` downloads | **Completed** |
| **3** | **Project Management** | IndexedDB local sketch storage, ZIP project export, sample code templates | *In Progress* |
| **4** | **Browser Flashing** | WebSerial / WebUSB in-browser flashing directly to connected boards | *Planned* |

---

## 📄 License

Rovixane Forge is free and open-source under the [MIT License](LICENSE).
