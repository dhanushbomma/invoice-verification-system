import { useEffect, useState } from 'react';
import { Info, Save } from 'lucide-react';
import { api } from '../api';
import type { AppSettings } from '../types';

interface SettingsViewProps {
  onSettingsUpdated: (settings: AppSettings) => void;
}

export function SettingsView({ onSettingsUpdated }: SettingsViewProps) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((res) => setSettings(res.settings))
      .catch((err) =>
        setMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to load settings.',
        })
      )
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      setSaving(true);
      setMessage(null);
      const res = await api.updateSettings({
        extractionProvider: settings.extractionProvider,
        roundingTolerance: settings.roundingTolerance,
        maxFileSizeMb: settings.maxFileSizeMb,
        defaultReviewerId: settings.defaultReviewerId,
      });
      setSettings(res.settings);
      onSettingsUpdated(res.settings);
      setMessage({ type: 'success', text: 'System configuration saved to SQLite.' });
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-sm text-slate-500">
        Loading configuration...
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      {/* External AI Processing Disclosure */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-start gap-3">
        <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 space-y-1.5">
          <div className="font-semibold text-slate-900">
            External AI Processing &amp; Credential Policy
          </div>
          <p>
            When <strong>Gemini AI + Rule-Based Fallback</strong> is enabled, uploaded supplier
            invoice documents are transmitted securely from the backend server to the Google Gemini
            API using server-side environment credentials (never exposed in the browser).
          </p>
          <p>
            Server Gemini Credential Status:{' '}
            <strong className={settings.geminiKeyConfigured ? 'text-emerald-700' : 'text-amber-700'}>
              {settings.geminiKeyConfigured
                ? 'Configured in server environment'
                : 'Not configured — deterministic rule-based fallback will be used automatically'}
            </strong>
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white border border-slate-200 rounded-lg p-6 space-y-5"
      >
        <h2 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-3">
          Extraction &amp; Validation Settings
        </h2>

        {message && (
          <div
            className={`p-3 rounded text-xs border ${
              message.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {message.text}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Configurable Extraction Provider
          </label>
          <select
            value={settings.extractionProvider}
            onChange={(e) =>
              setSettings({
                ...settings,
                extractionProvider: e.target.value as AppSettings['extractionProvider'],
              })
            }
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="gemini_with_fallback">
              Gemini AI Structured JSON + Automatic Rule-Based Fallback
            </option>
            <option value="rule_based_only">
              Local Rule-Based Extraction Only (No External AI Calls)
            </option>
          </select>
          <p className="text-xs text-slate-500 mt-1">
            Switch to Local Rule-Based Extraction Only for offline/air-gapped council testing or when external AI processing is restricted.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Default Reviewer ID
            </label>
            <input
              type="text"
              value={settings.defaultReviewerId}
              onChange={(e) => setSettings({ ...settings, defaultReviewerId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Rounding Tolerance ($)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              max="1"
              value={settings.roundingTolerance}
              onChange={(e) =>
                setSettings({ ...settings, roundingTolerance: Number(e.target.value) || 0 })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Max Upload Size (MB)
            </label>
            <input
              type="number"
              min="1"
              max="25"
              value={settings.maxFileSizeMb}
              onChange={(e) =>
                setSettings({ ...settings, maxFileSizeMb: Number(e.target.value) || 10 })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
