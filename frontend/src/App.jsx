import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import ChatPage from './pages/ChatPage.jsx'

const AdminPage = lazy(() => import('./pages/AdminPage.jsx'))

export default function App() {
  return (
    <Routes>
      <Route path="/admin/*" element={
        <Suspense fallback={<div className="admin-center"><div className="spinner" /></div>}><AdminPage /></Suspense>
      } />
      <Route path="*" element={<ChatPage />} />
    </Routes>
  )
}
