import { lazy, type ComponentType } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/layout/RequireAuth';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';

/** Load a page's code only when it is first visited (keeps the login bundle small; charts load later). */
function page<K extends string>(loader: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(() => loader().then((module) => ({ default: module[name] })));
}

const DashboardPage = page(() => import('@/pages/DashboardPage'), 'DashboardPage');
const ServicesPage = page(() => import('@/pages/ServicesPage'), 'ServicesPage');
const ServiceDetailPage = page(() => import('@/pages/ServiceDetailPage'), 'ServiceDetailPage');
const IncidentsPage = page(() => import('@/pages/IncidentsPage'), 'IncidentsPage');
const IncidentDetailPage = page(() => import('@/pages/IncidentDetailPage'), 'IncidentDetailPage');
const SimulationPage = page(() => import('@/pages/SimulationPage'), 'SimulationPage');
const ActivityPage = page(() => import('@/pages/ActivityPage'), 'ActivityPage');
const NotFoundPage = page(() => import('@/pages/NotFoundPage'), 'NotFoundPage');

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="services" element={<ServicesPage />} />
            <Route path="services/:id" element={<ServiceDetailPage />} />
            <Route path="incidents" element={<IncidentsPage />} />
            <Route path="incidents/:id" element={<IncidentDetailPage />} />
            <Route path="simulation" element={<SimulationPage />} />
            <Route path="activity" element={<ActivityPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
