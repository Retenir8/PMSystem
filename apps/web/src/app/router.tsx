import { BrowserRouter, Route, Routes } from 'react-router-dom'

import { AlertIntelligencePage } from '../pages/AlertIntelligencePage'
import { CollaborationWorkspacePage } from '../pages/CollaborationWorkspacePage'
import { DashboardPage } from '../pages/DashboardPage'
import { EquipmentLedgerPage } from '../pages/EquipmentLedgerPage'
import { PerformanceManagementPage } from '../pages/PerformanceManagementPage'

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/focus" element={<CollaborationWorkspacePage />} />
        <Route path="/alerts" element={<AlertIntelligencePage />} />
        <Route
          path="/assets"
          element={<EquipmentLedgerPage />}
        />
        <Route
          path="/performance"
          element={<PerformanceManagementPage />}
        />
      </Routes>
    </BrowserRouter>
  )
}
