import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { UsersPage } from './pages/UsersPage';
import { CrisisPage } from './pages/CrisisPage';
import { QualityPage } from './pages/QualityPage';
import { RagPage } from './pages/RagPage';
import { GovernancePage } from './pages/GovernancePage';
import { SystemPage } from './pages/SystemPage';
import { AuditPage } from './pages/AuditPage';
import { AccessPage } from './pages/AccessPage';
import { SecurityPage } from './pages/SecurityPage';
import { SsoCallbackPage } from './pages/SsoCallbackPage';
import { InsightsPage } from './pages/InsightsPage';

const ExperimentsPage = lazy(() =>
  import('./pages/ExperimentsPage').then((module) => ({
    default: module.ExperimentsPage,
  }))
);
const OperationsCenterPage = lazy(() =>
  import('./pages/OperationsCenterPage').then((module) => ({
    default: module.OperationsCenterPage,
  }))
);

export const App = () => (
  <BrowserRouter>
    <Suspense fallback={<div className="p-8 text-slate-500">正在加载管理模块…</div>}>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/sso/callback" element={<SsoCallbackPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<ProtectedRoute permission="dashboard:view"><DashboardPage /></ProtectedRoute>} />
        <Route path="insights" element={<ProtectedRoute permission="insights:view"><InsightsPage /></ProtectedRoute>} />
        <Route path="users" element={<ProtectedRoute permission="users:view"><UsersPage /></ProtectedRoute>} />
        <Route path="crisis" element={<ProtectedRoute permission="crisis:view"><CrisisPage /></ProtectedRoute>} />
        <Route path="quality" element={<ProtectedRoute permission="feedback:view"><QualityPage /></ProtectedRoute>} />
        <Route path="experiments" element={<ProtectedRoute permission="experiments:view"><ExperimentsPage /></ProtectedRoute>} />
        <Route path="rag" element={<ProtectedRoute permission="rag:view"><RagPage /></ProtectedRoute>} />
        <Route path="governance" element={<ProtectedRoute permission="governance:view"><GovernancePage /></ProtectedRoute>} />
        <Route path="security" element={<ProtectedRoute permission="security:view"><SecurityPage /></ProtectedRoute>} />
        <Route path="system" element={<ProtectedRoute permission="system:view"><SystemPage /></ProtectedRoute>} />
        <Route path="operations" element={<ProtectedRoute permission="system:view"><OperationsCenterPage /></ProtectedRoute>} />
        <Route path="audit" element={<ProtectedRoute permission="audit:view"><AuditPage /></ProtectedRoute>} />
        <Route path="access" element={<ProtectedRoute permission="audit:view"><AccessPage /></ProtectedRoute>} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
    </Suspense>
  </BrowserRouter>
);
