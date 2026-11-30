import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from './components/layout/Layout'
import { HomePage } from './pages/HomePage'
import { StudioPage } from './pages/StudioPage'
import { BoardsPage } from './pages/BoardsPage'
import { DocsPage } from './pages/DocsPage'
import { AboutPage } from './pages/AboutPage'

export default function App() {
  // import.meta.env.BASE_URL is '/' in dev and '/rovixane-forge/' in the
  // GitHub Pages build (see vite.config.ts). Strip the trailing slash for
  // the router basename so /studio etc. resolve under the subpath.
  const basename = import.meta.env.BASE_URL.replace(/\/$/, '')
  return (
    <BrowserRouter basename={basename}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="studio" element={<StudioPage />} />
          <Route path="boards" element={<BoardsPage />} />
          <Route path="docs" element={<DocsPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
