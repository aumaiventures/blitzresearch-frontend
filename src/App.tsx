import { useEffect, useState } from 'react'
import { AppShell } from '@/layouts/AppShell'
import { Login } from '@/pages/Login'
import { useAuth } from '@/contexts/AuthContext'

function App() {
  const { token } = useAuth()
  const [isAuthenticated, setIsAuthenticated] = useState(false)

  useEffect(() => {
    setIsAuthenticated(!!token)
  }, [token])

  if (!isAuthenticated) {
    return <Login onLogin={() => setIsAuthenticated(true)} />
  }

  return <AppShell />
}

export default App

