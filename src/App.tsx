import { useEffect, useState } from 'react';
import {
  CheckSquare,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Menu,
  Settings,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { api } from './api';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { ReportsView } from './components/ReportsView';
import { ReviewView } from './components/ReviewView';
import { SettingsView } from './components/SettingsView';
import { UploadView } from './components/UploadView';
import type { AppSettings } from './types';

type PageKey = 'dashboard' | 'upload' | 'review' | 'history' | 'reports' | 'settings';

const NAV_ITEMS: Array<{ key: PageKey; label: string; icon: typeof LayoutDashboard }> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'upload', label: 'Upload Invoice', icon: Upload },
  { key: 'review', label: 'Invoice Review', icon: CheckSquare },
  { key: 'history', label: 'Invoice History', icon: History },
  { key: 'reports', label: 'Verification Reports', icon: FileSpreadsheet },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activePage, setActivePage] = useState<PageKey>('dashboard');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<number | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((res) => setSettings(res.settings))
      .catch(() => {});
  }, []);

  const currentNav = NAV_ITEMS.find((n) => n.key === activePage) || NAV_ITEMS[0];

  const openInvoiceInReview = (id: number) => {
    setSelectedInvoiceId(id);
    setActivePage('review');
    setMobileNavOpen(false);
  };

  const openInvoiceReport = (id: number) => {
    setSelectedInvoiceId(id);
    setActivePage('reports');
    setMobileNavOpen(false);
  };

  const navigateTo = (key: PageKey) => {
    setActivePage(key);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-slate-900 shrink-0" />
          <span className="font-display font-bold text-base tracking-tight text-slate-900 whitespace-nowrap">
            SmartDocs CivicVerify
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.key;
            return (
              <button
                key={item.key}
                onClick={() => navigateTo(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <div className="font-medium text-slate-700">City Council Accounts Payable</div>
          <div>Clerk-controlled verification</div>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 bg-white h-full border-r border-slate-200 flex flex-col z-50">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display font-bold text-base text-slate-900">
                SmartDocs CivicVerify
              </span>
              <button
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => navigateTo(item.key)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb — Reviewer Context — 1 Primary Action */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 hidden sm:inline">CivicVerify</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 font-mono whitespace-nowrap">
              Reviewer: {settings?.defaultReviewerId || 'clerk-ap-01'}
            </span>
            <button
              onClick={() => navigateTo('upload')}
              className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Invoice</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activePage === 'dashboard' && (
            <DashboardView
              onNavigateUpload={() => navigateTo('upload')}
              onOpenInvoice={openInvoiceInReview}
              onNavigateHistory={() => navigateTo('history')}
            />
          )}

          {activePage === 'upload' && (
            <UploadView onOpenReview={openInvoiceInReview} />
          )}

          {activePage === 'review' && (
            <ReviewView
              selectedInvoiceId={selectedInvoiceId}
              onSelectInvoice={(id) => setSelectedInvoiceId(id)}
              onOpenReport={openInvoiceReport}
              onNavigateUpload={() => navigateTo('upload')}
              defaultReviewerId={settings?.defaultReviewerId || 'clerk-ap-01'}
            />
          )}

          {activePage === 'history' && (
            <HistoryView
              onOpenReview={openInvoiceInReview}
              onOpenReport={openInvoiceReport}
              onNavigateUpload={() => navigateTo('upload')}
            />
          )}

          {activePage === 'reports' && (
            <ReportsView
              selectedInvoiceId={selectedInvoiceId}
              onSelectInvoice={(id) => setSelectedInvoiceId(id)}
              onNavigateUpload={() => navigateTo('upload')}
            />
          )}

          {activePage === 'settings' && (
            <SettingsView onSettingsUpdated={(s) => setSettings(s)} />
          )}
        </main>
      </div>
    </div>
  );
}
