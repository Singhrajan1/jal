import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, Shield, Sliders, User, Info, Database, Trash2, CheckCircle2, Plus, Upload, Volume2, VolumeX } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { useSound } from '../context/SoundContext';
import { useToast } from '../context/ToastContext';

export default function SettingsPage() {
  const { user, refreshUser, refreshSettings, demoStatus, refreshDemoStatus } = useAuth();
  const { isMuted, toggleMute, playAlertSound } = useSound();
  const isAdmin = user?.role === 'admin';
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [removeDemoStaff, setRemoveDemoStaff] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [savingPw, setSavingPw] = useState(false);

  const [appSettings, setAppSettings] = useState({
    organization_name: 'JalRakshak Smart Campus',
    preferred_unit: 'L',
    sudden_increase_threshold_pct: '30',
    high_usage_multiplier: '1.0',
    possible_leakage_consecutive_days: '3',
    missing_reading_days: '2',
    auto_evaluate_alerts: 'true',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setFullName(user?.full_name || '');
  }, [user]);

  useEffect(() => {
    refreshDemoStatus?.();
    api
      .get('/settings')
      .then((res) => {
        setAppSettings((prev) => ({ ...prev, ...res.data }));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [refreshDemoStatus]);

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await api.put('/auth/profile', { full_name: fullName.trim() });
      await refreshUser();
      toast.success('Profile updated.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (pwForm.new_password !== pwForm.confirm_password) {
      toast.error('New passwords do not match.');
      return;
    }
    setSavingPw(true);
    try {
      await api.put('/auth/password', {
        current_password: pwForm.current_password,
        new_password: pwForm.new_password,
      });
      setPwForm({ current_password: '', new_password: '', confirm_password: '' });
      toast.success('Password changed successfully.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to change password.'));
    } finally {
      setSavingPw(false);
    }
  };

  const handleSettingsSave = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.put('/settings', { settings: appSettings });
      await refreshSettings();
      toast.success('Alert thresholds & display settings saved.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update application settings.'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClearDemoData = async () => {
    setClearingDemo(true);
    try {
      const res = await api.delete('/dashboard/demo-data', {
        params: { confirm: true, remove_demo_staff: removeDemoStaff },
      });
      await refreshDemoStatus();
      const r = res.data?.removed || {};
      toast.success(
        `Removed ${r.removed_buildings || 0} sample building(s) and ${r.removed_readings || 0} sample reading(s). Real records were kept safe.`
      );
      setConfirmClearOpen(false);
      setRemoveDemoStaff(false);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to remove sample data.'));
    } finally {
      setClearingDemo(false);
    }
  };

  if (loading) {
    return (
      <Layout title="Settings">
        <LoadingSpinner />
      </Layout>
    );
  }

  return (
    <Layout title="Settings">
      <div className="max-w-4xl space-y-6">
        {/* Profile */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
          <div className="flex items-center gap-2.5 mb-4">
            <User className="w-5 h-5 text-water-600" />
            <h2 className="text-lg font-bold text-navy-900">User Profile</h2>
          </div>
          <form onSubmit={handleProfileSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">Full Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">Email (Read-only)</label>
              <input
                type="email"
                disabled
                value={user?.email || ''}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-sm"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-900 text-white text-sm font-semibold hover:bg-navy-800"
              >
                <Save className="w-4 h-4" />
                {savingProfile ? 'Saving...' : 'Update Profile'}
              </button>
            </div>
          </form>
        </div>

        {/* Password Change */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
          <div className="flex items-center gap-2.5 mb-4">
            <Shield className="w-5 h-5 text-water-600" />
            <h2 className="text-lg font-bold text-navy-900">Change Password</h2>
          </div>
          <form onSubmit={handlePasswordChange} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">Current Password</label>
              <input
                type="password"
                required
                value={pwForm.current_password}
                onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">New Password (min 8)</label>
              <input
                type="password"
                required
                minLength={8}
                value={pwForm.new_password}
                onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">Confirm New Password</label>
              <input
                type="password"
                required
                value={pwForm.confirm_password}
                onChange={(e) => setPwForm({ ...pwForm, confirm_password: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="sm:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={savingPw}
                className="px-4 py-2 rounded-xl bg-water-600 text-white text-sm font-semibold hover:bg-water-700"
              >
                {savingPw ? 'Updating...' : 'Change Password'}
              </button>
            </div>
          </form>
        </div>

        {/* Alert Thresholds & Display Units (Admin editable, Staff read-only) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <Sliders className="w-5 h-5 text-tealx-600" />
              <h2 className="text-lg font-bold text-navy-900">Alert Rules &amp; Unit Configuration</h2>
            </div>
            {!isAdmin && (
              <span className="text-xs font-semibold text-slate-400">Admin-managed</span>
            )}
          </div>
          <form onSubmit={handleSettingsSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">Organization Name</label>
              <input
                type="text"
                disabled={!isAdmin}
                value={appSettings.organization_name}
                onChange={(e) => setAppSettings({ ...appSettings, organization_name: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">Preferred Display Unit</label>
              <select
                disabled={!isAdmin}
                value={appSettings.preferred_unit}
                onChange={(e) => setAppSettings({ ...appSettings, preferred_unit: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-50"
              >
                <option value="L">Litres (L)</option>
                <option value="kL">Kilolitres (kL)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">
                Sudden Increase Threshold (%)
              </label>
              <input
                type="number"
                min={1}
                step="any"
                disabled={!isAdmin}
                value={appSettings.sudden_increase_threshold_pct}
                onChange={(e) => setAppSettings({ ...appSettings, sudden_increase_threshold_pct: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">
                High Usage Limit Multiplier
              </label>
              <input
                type="number"
                min={0.1}
                step="0.1"
                disabled={!isAdmin}
                value={appSettings.high_usage_multiplier}
                onChange={(e) => setAppSettings({ ...appSettings, high_usage_multiplier: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">
                Possible Leakage Consecutive Days
              </label>
              <input
                type="number"
                min={2}
                disabled={!isAdmin}
                value={appSettings.possible_leakage_consecutive_days}
                onChange={(e) => setAppSettings({ ...appSettings, possible_leakage_consecutive_days: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1">
                Missing Reading Reminder (Days)
              </label>
              <input
                type="number"
                min={1}
                disabled={!isAdmin}
                value={appSettings.missing_reading_days}
                onChange={(e) => setAppSettings({ ...appSettings, missing_reading_days: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50"
              />
            </div>

            <div className="sm:col-span-2 pt-1">
              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={String(appSettings.auto_evaluate_alerts).toLowerCase() === 'true'}
                  onChange={(e) =>
                    setAppSettings({
                      ...appSettings,
                      auto_evaluate_alerts: e.target.checked ? 'true' : 'false',
                    })
                  }
                  className="mt-0.5 rounded border-slate-300 text-water-600 focus:ring-water-500 disabled:opacity-60"
                />
                <span className="text-sm">
                  <span className="font-semibold text-navy-900 block">
                    Automatically check alerts when readings or limits change
                  </span>
                  <span className="text-xs text-slate-500">
                    When turned on, JalRakshak automatically checks for high usage, sudden spikes, possible leaks, and missing readings after saving a reading or updating a building limit.
                  </span>
                </span>
              </label>
            </div>

            {isAdmin && (
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold"
                >
                  <Save className="w-4 h-4" />
                  {savingSettings ? 'Saving...' : 'Save Configuration'}
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Data Source & Sample Data Management (Admin) */}
        {isAdmin && demoStatus && (
          <div id="data-management" className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Database className="w-5 h-5 text-amber-600" />
                <h2 className="text-lg font-bold text-navy-900">Data Source &amp; Sample Data Management</h2>
              </div>
              {demoStatus.has_demo_data ? (
                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
                  Contains Sample Data
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Clean / Real Data Only
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <p className="text-amber-700 font-semibold">Sample Buildings</p>
                <p className="text-xl font-bold text-amber-950 mt-0.5 tabular-nums">{demoStatus.demo_buildings}</p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <p className="text-amber-700 font-semibold">Sample Readings</p>
                <p className="text-xl font-bold text-amber-950 mt-0.5 tabular-nums">{demoStatus.demo_readings}</p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-emerald-700 font-semibold">Real Buildings</p>
                <p className="text-xl font-bold text-emerald-950 mt-0.5 tabular-nums">{demoStatus.real_buildings}</p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-emerald-700 font-semibold">Real Readings</p>
                <p className="text-xl font-bold text-emerald-950 mt-0.5 tabular-nums">{demoStatus.real_readings}</p>
              </div>
            </div>

            {demoStatus.has_demo_data ? (
              <div className="space-y-3 pt-1">
                <p className="text-sm text-slate-600 leading-relaxed">
                  You can safely remove all <span className="font-semibold">[DEMO]</span> example buildings, meters,
                  readings, alerts, and sample scores once you are ready to use real community data. Your real records
                  and administrator account will <strong>not</strong> be deleted.
                </p>
                {demoStatus.demo_staff_users > 0 && (
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={removeDemoStaff}
                      onChange={(e) => setRemoveDemoStaff(e.target.checked)}
                      className="rounded border-slate-300 text-rose-600"
                    />
                    Also remove {demoStatus.demo_staff_users} unused sample staff account(s) (only if not assigned to real buildings)
                  </label>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmClearOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition"
                  >
                    <Trash2 className="w-4 h-4" /> Remove Sample (Demo) Data
                  </button>
                  <Link
                    to="/buildings/new"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 text-navy-900 text-sm font-semibold hover:bg-slate-200 transition"
                  >
                    <Plus className="w-4 h-4" /> Add Real Building
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <p className="text-sm text-slate-600 flex-1 min-w-[220px]">
                  No sample/demo records remain. Add your real buildings and meters, or import a CSV/Excel reading sheet.
                </p>
                <Link
                  to="/buildings/new"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 text-white text-sm font-semibold hover:bg-navy-800 transition"
                >
                  <Plus className="w-4 h-4" /> Add Building
                </Link>
                <Link
                  to="/readings/import"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 text-navy-900 text-sm font-semibold hover:bg-slate-50 transition"
                >
                  <Upload className="w-4 h-4" /> Import Readings
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Notification Sound Preferences */}
        <div className="bg-white rounded-2xl border border-cream-300/80 p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {isMuted ? (
              <VolumeX className="w-5 h-5 text-tomato-600 shrink-0 mt-0.5" />
            ) : (
              <Volume2 className="w-5 h-5 text-sage-700 shrink-0 mt-0.5" />
            )}
            <div>
              <h2 className="text-lg font-bold text-ink-900">Alert Sound Preferences</h2>
              <p className="text-xs text-ink-500 mt-0.5">
                Sound preference is saved in your browser. Muting never disables backend monitoring or visual notifications.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => playAlertSound(null, 'high', true)}
              className="px-3.5 py-2 rounded-xl bg-cream-100 border border-cream-300 text-xs font-semibold text-ink-800 hover:bg-cream-200 transition"
            >
              Test Chime
            </button>
            <button
              type="button"
              onClick={toggleMute}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition ${
                isMuted
                  ? 'bg-tomato-50 text-tomato-700 border-tomato-200 hover:bg-tomato-100'
                  : 'bg-sage-400 text-ink-900 border-sage-500/30 hover:bg-sage-500 hover:text-white'
              }`}
            >
              {isMuted ? 'Unmute Sounds' : 'Mute Sounds'}
            </button>
          </div>
        </div>

        {/* App Info */}
        <div className="bg-slate-100 rounded-2xl border border-slate-200 p-5 flex items-start gap-3 text-xs text-slate-600">
          <Info className="w-5 h-5 text-navy-900 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-navy-900 text-sm">
              JalRakshak — Smart Water Monitoring &amp; Conservation Platform (v1.0.0)
            </p>
            <p className="mt-1">
              Developed by Team Byte Coders for FutureX 2026 IDEATHON (Theme: Water Conservation &amp; Resource Management).
              Core scoring and alerts use transparent deterministic rules, paired with an optional bilingual (English/Hindi)
              AI Assistant with a built-in offline guide fallback.
            </p>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={handleClearDemoData}
        loading={clearingDemo}
        title="Remove Sample (Demo) Data"
        message={`This will permanently remove ${demoStatus?.demo_buildings || 0} [DEMO] building(s), ${demoStatus?.demo_meters || 0} sample meter(s), ${demoStatus?.demo_readings || 0} sample reading(s), and their alerts/scores.${
          removeDemoStaff ? ' Unused seeded demo staff accounts will also be removed.' : ''
        } All real buildings, real readings, and your admin account will stay untouched.`}
        confirmText="Yes, Remove Sample Data"
      />
    </Layout>
  );
}
