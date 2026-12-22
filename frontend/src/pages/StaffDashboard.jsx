import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Droplets,
  AlertTriangle,
  Award,
  Plus,
  Lightbulb,
  CalendarDays,
} from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import StatCard from '../components/StatCard';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { alertTypeLabel, formatDate, formatWater } from '../utils/format';

export default function StaffDashboard() {
  const { user, preferredUnit } = useAuth();
  const { subscribe } = useRealtime();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [buildings, setBuildings] = useState([]);
  const [featuredTip, setFeaturedTip] = useState(null);

  const loadStaff = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const [sumRes, bRes, tipRes] = await Promise.all([
        api.get('/dashboard/summary'),
        api.get('/buildings', { params: { page_size: 200 } }),
        api.get('/tips/featured'),
      ]);
      setSummary(sumRes.data);
      setBuildings(bRes.data.items || []);
      setFeaturedTip(tipRes.data);
    } catch (err) {
      if (showSpinner) toast.error(extractErrorMessage(err, 'Failed to load staff dashboard.'));
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadStaff(true);
  }, [loadStaff]);

  useEffect(() => {
    return subscribe(
      ['reading_created', 'telemetry_received', 'tank_updated', 'alert_created', 'alert_updated'],
      () => loadStaff(false)
    );
  }, [subscribe, loadStaff]);

  if (loading) {
    return (
      <Layout title="Staff Dashboard">
        <LoadingSpinner label="Loading your assigned buildings..." />
      </Layout>
    );
  }

  return (
    <Layout title="Staff Dashboard">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Welcome, {user?.full_name}</h2>
          <p className="text-sm text-slate-500">
            Showing water data, meters, and alerts for your assigned buildings
          </p>
        </div>
        <Link
          to="/readings/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold shadow-sm hover:opacity-95 transition self-start"
        >
          <Plus className="w-4 h-4" /> Add Water Reading
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          title="Assigned Buildings"
          value={summary?.total_buildings ?? 0}
          subtitle="Buildings under your care"
          icon={Building2}
          accent="navy"
        />
        <StatCard
          title="Today's Consumption"
          value={formatWater(summary?.today_consumption || 0, preferredUnit)}
          subtitle="Across assigned meters"
          icon={Droplets}
          accent="water"
        />
        <StatCard
          title="Monthly Consumption"
          value={formatWater(summary?.monthly_consumption || 0, preferredUnit)}
          subtitle="Current month total"
          icon={CalendarDays}
          accent="teal"
        />
        <StatCard
          title="Active Alerts"
          value={summary?.active_alerts ?? 0}
          subtitle={`Score: ${summary?.conservation_score != null ? `${summary.conservation_score}/100` : 'N/A'}`}
          icon={AlertTriangle}
          accent={(summary?.active_alerts || 0) > 0 ? 'rose' : 'emerald'}
        />
      </div>

      {featuredTip && (
        <div className="mb-8 bg-gradient-to-r from-tealx-50 to-water-50 border border-tealx-100 rounded-2xl p-5 flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-tealx-600 text-white flex items-center justify-center shrink-0">
            <Lightbulb className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-tealx-700">
                Daily Conservation Tip • {featuredTip.category}
              </span>
            </div>
            <h3 className="text-base font-bold text-navy-900 mt-1">{featuredTip.title}</h3>
            <p className="text-sm text-slate-600 mt-1">{featuredTip.description}</p>
          </div>
        </div>
      )}

      {/* Assigned Buildings */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-navy-900">Your Assigned Buildings</h3>
          <Link to="/buildings" className="text-xs font-semibold text-water-600 hover:underline">
            View All
          </Link>
        </div>
        {buildings.length === 0 ? (
          <EmptyState
            title="No buildings assigned yet"
            description="Ask an administrator to assign one or more buildings to your staff account."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {buildings.map((b) => (
              <Link
                key={b.id}
                to={`/buildings/${b.id}`}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-card hover:shadow-elevated transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-water-700 bg-water-50 px-2 py-0.5 rounded-md">
                      {b.building_type}
                    </span>
                    <h4 className="text-base font-bold text-navy-900 mt-2">{b.name}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">{b.address}</p>
                  </div>
                  <Award className="w-5 h-5 text-tealx-600 shrink-0" />
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <p className="text-slate-400">Meters</p>
                    <p className="font-bold text-navy-900">{b.meter_count}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Daily Limit</p>
                    <p className="font-bold text-navy-900">{formatWater(b.daily_usage_limit, preferredUnit)}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Alerts</p>
                    <p className={`font-bold ${b.active_alerts > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {b.active_alerts}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Recent Readings & Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-base font-bold text-navy-900">Recent Meter Readings</h3>
            <Link to="/readings" className="text-xs font-semibold text-water-600 hover:underline">
              Full History
            </Link>
          </div>
          {!summary?.recent_readings?.length ? (
            <div className="p-6">
              <EmptyState title="No readings logged" description="Use Add Water Reading to record today's meter value." />
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.recent_readings.map((r) => (
                <div key={r.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-navy-900">{r.building_name}</p>
                    <p className="text-xs text-slate-500">
                      {r.meter_name} • {formatDate(r.reading_date)}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-water-700 tabular-nums">
                    {formatWater(r.consumption, preferredUnit)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-base font-bold text-navy-900">Assigned Building Alerts</h3>
            <Link to="/alerts" className="text-xs font-semibold text-water-600 hover:underline">
              View Alerts
            </Link>
          </div>
          {!summary?.recent_alerts?.length ? (
            <div className="p-6">
              <EmptyState title="No active alerts" description="No abnormal usage detected in your assigned buildings." />
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.recent_alerts.map((a) => (
                <div key={a.id} className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-navy-900">{alertTypeLabel(a.alert_type)}</span>
                    <StatusBadge value={a.status} />
                  </div>
                  <p className="text-xs font-semibold text-water-700 mt-1">{a.building_name}</p>
                  <p className="text-xs text-slate-600 mt-1">{a.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
