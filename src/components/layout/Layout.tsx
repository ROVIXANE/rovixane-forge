import { Outlet, useLocation } from 'react-router-dom'
import { Header } from './Header'
import { Footer } from './Footer'

export function Layout() {
  const location = useLocation()
  const isStudio = location.pathname === '/studio'

  return (
    <div className="flex flex-col min-h-screen bg-forge-bg">
      <Header />
      <main className={`flex-1 ${isStudio ? 'flex flex-col' : ''}`}>
        <Outlet />
      </main>
      {!isStudio && <Footer />}
    </div>
  )
}
