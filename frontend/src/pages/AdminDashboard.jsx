import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Droplets,
  CalendarDays,
  Building2,
  Gauge,
  AlertTriangle,
  Award,
  ArrowRight,
  Plus,
  Cpu,
  WifiOff,
  Cylinder,
  Route,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import StatCard from '../components/StatCard';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { alertTypeLabel, dataSourceLabel, formatDate, formatWater } from '../utils/format';

export default function AdminDashboard() {
  const { preferredUnit } = useAuth();
  const { subscribe } = useRealtime();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [trends, setTrends] = useState({ daily: [], monthly: [] });
  const [comparison, setComparison] = useState([]);

  const fetchDashboard = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const [sumRes, trRes, cmpRes] = await Promise.all([
        api.get('/dashboard/summary'),
        api.get('/dashboard/consumption-trends?days=30'),
        api.get('/dashboard/building-comparison?days=30'),
      ]);
      setSummary(sumRes.data);
      setTrends(trRes.data);
      setComparison(cmpRes.data);
    } catch (err) {
      if (showSpinner) toast.error(extractErrorMessage(err, 'Failed to load dashboard data.'));
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchDashboard(true);
  }, [fetchDashboard]);

  // Auto-refresh without page reload on real-time SSE events
  useEffect(() => {
    return subscribe(
      ['reading_created', 'telemetry_received', 'tank_updated', 'distribution_recorded', 'alert_created', 'alert_updated', 'device_updated'],
      () => {
        fetchDashboard(false);
      }
    );
  }, [subscribe, fetchDashboard]);

  if (loading) {
    return (
      <Layout title="Administrator Dashboard">
        <LoadingSpinner label="Loading water analytics..." />
      </Layout>
    );
  }

  const dailyData = (trends.daily || []).map((d) => ({
    ...d,
    displayValue: preferredUnit === 'kL' ? Number((d.consumption / 1000).toFixed(2)) : d.consumption,
  }));

  const monthlyData = (trends.monthly || []).map((m) => ({
    ...m,
    displayValue: preferredUnit === 'kL' ? Number((m.consumption / 1000).toFixed(2)) : m.consumption,
  }));

  const comparisonData = (comparison || []).map((b) => ({
    name: b.building_name,
    usage: preferredUnit === 'kL' ? Number((b.period_consumption / 1000).toFixed(2)) : b.period_consumption,
  }));

  const todayStr = new Date().toISOString().slice(0, 10);
  const todaySubtitle = !summary?.latest_reading_date
    ? 'No readings recorded yet'
    : (summary?.today_consumption || 0) === 0 && summary.latest_reading_date < todayStr
    ? `No reading for today yet (latest: ${formatDate(summary.latest_reading_date)})`
    : `Latest recorded: ${formatDate(summary.latest_reading_date)}`;

  return (
    <Layout title="Administrator Dashboard">
      {/* Header Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Campus &amp; Organization Overview</h2>
          <p className="text-sm text-slate-500">
            Live database metrics across all monitored buildings and water meters
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/readings/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold shadow-sm hover:opacity-95 transition"
          >
            <Plus className="w-4 h-4" /> Log Reading
          </Link>
          <Link
            to="/buildings/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 text-navy-900 text-sm font-semibold hover:bg-slate-50 transition"
          >
            <Building2 className="w-4 h-4" /> Add Building
          </Link>
        </div>
      </div>

      {/* 6 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-4">
        <StatCard
          title="Today's Water Consumption"
          value={formatWater(summary?.today_consumption || 0, preferredUnit)}
          subtitle={todaySubtitle}
          icon={Droplets}
          accent="sage"
        />
        <StatCard
          title="Monthly Water Consumption"
          value={formatWater(summary?.monthly_consumption || 0, preferredUnit)}
          subtitle="Current calendar month total"
          icon={CalendarDays}
          accent="sage"
        />
        <StatCard
          title="Total Buildings Monitored"
          value={summary?.total_buildings ?? 0}
          subtitle={`${summary?.total_meters ?? 0} water meters tracked`}
          icon={Building2}
          accent="navy"
        />
        <StatCard
          title="Registered IoT Devices"
          value={summary?.total_devices ?? 0}
          subtitle={`${summary?.active_sensors ?? 0} active sensor(s) configured`}
          icon={Cpu}
          accent="sage"
        />
        <StatCard
          title="Active Alerts"
          value={summary?.active_alerts ?? 0}
          subtitle="New & acknowledged conditions"
          icon={AlertTriangle}
          accent={(summary?.active_alerts || 0) > 0 ? 'tomato' : 'sage'}
        />
        <StatCard
          title="Water Conservation Score"
          value={summary?.conservation_score != null ? `${summary.conservation_score} / 100` : 'N/A'}
          subtitle={summary?.conservation_category || 'Insufficient Data'}
          icon={Award}
          accent="sage"
        />
      </div>

      {/* Hardware, Tanks & Distribution Status Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <StatCard
          title="Disconnected Devices"
          value={summary?.disconnected_devices ?? 0}
          subtitle="Devices offline or awaiting heartbeat"
          icon={WifiOff}
          accent={(summary?.disconnected_devices || 0) > 0 ? 'tomato' : 'sage'}
        />
        <StatCard
          title="Smart Water Tanks"
          value={summary?.total_tanks ?? 0}
          subtitle="Live level monitoring & overflow alerts"
          icon={Cylinder}
          accent="navy"
        />
        <StatCard
          title="Possible Water Losses"
          value={summary?.possible_water_losses ?? 0}
          subtitle={`${summary?.total_pipelines ?? 0} pipeline(s) tracked • ${summary?.warning_pipelines ?? 0} warning`}
          icon={Route}
          accent={(summary?.possible_water_losses || 0) > 0 ? 'tomato' : 'sage'}
        />
      </div>

      {/* Live Tank Levels Snapshot */}
      {summary?.tank_summary?.length > 0 && (
        <div className="mb-8 bg-white rounded-2xl border border-cream-300/80 p-6 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-ink-900">Current Tank Levels</h3>
              <p className="text-xs text-ink-500">Live updates via SSE • shows data source for each tank</p>
            </div>
            <Link to="/tanks" className="text-xs font-semibold text-sage-700 hover:underline inline-flex items-center gap-1">
              Manage Tanks <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {summary.tank_summary.slice(0, 4).map((t) => {
              const isAlert = ['full', 'overflow', 'empty'].includes(t.status);
              return (
                <div key={t.id} className={`p-3.5 rounded-xl border ${isAlert ? 'border-tomato-200 bg-tomato-50/40' : 'border-cream-200 bg-cream-50'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink-900 truncate">{t.name}</span>
                    <StatusBadge value={t.status} />
                  </div>
                  <div className="mt-2.5 flex items-center gap-2.5">
                    <div className="flex-1 h-2 bg-cream-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${isAlert ? 'bg-tomato-500' : 'bg-sage-400'}`}
                        style={{ width: `${Math.min(100, Math.max(0, t.current_level_pct || 0))}%` }}
                      />
                    </div>
                    <span className="text-xs font-bold tabular-nums text-ink-900">{Number(t.current_level_pct || 0).toFixed(0)}%</span>
                  </div>
                  <p className="text-[11px] text-ink-500 mt-1.5 flex items-center justify-between">
                    <span>{formatWater(t.current_volume_litres, preferredUnit)}</span>
                    <span>{dataSourceLabel(t.last_data_source)}</span>
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-navy-900">Daily Water Consumption (Last 30 Days)</h3>
              <p className="text-xs text-slate-500">Aggregated consumption in {preferredUnit}</p>
            </div>
          </div>
          {dailyData.length === 0 ? (
            <EmptyState
              title="No daily consumption data"
              description="Add meter readings or import a CSV to populate daily usage charts."
            />
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyData}>
                  <defs>
                    <linearGradient id="waterGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#9CAF88" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#9CAF88" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E3D8" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#666E62' }} tickFormatter={(v) => v.slice(5)} />
                  <YAxis tick={{ fontSize: 11, fill: '#666E62' }} />
                  <Tooltip formatter={(val) => [`${val} ${preferredUnit}`, 'Consumption']} />
                  <Area type="monotone" dataKey="displayValue" stroke="#677B55" strokeWidth={2.5} fill="url(#waterGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-navy-900">Monthly Consumption Overview</h3>
              <p className="text-xs text-slate-500">Monthly water usage in {preferredUnit}</p>
            </div>
          </div>
          {monthlyData.length === 0 ? (
            <EmptyState
              title="No monthly consumption data"
              description="Monthly totals will appear automatically once readings are logged."
            />
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E3D8" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#666E62' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#666E62' }} />
                  <Tooltip formatter={(val) => [`${val} ${preferredUnit}`, 'Monthly Usage']} />
                  <Bar dataKey="displayValue" fill="#9CAF88" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Building Comparison + Conservation Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-8">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-navy-900">Building-Wise Water Consumption (30 Days)</h3>
              <p className="text-xs text-slate-500">Compare total usage across monitored facilities ({preferredUnit})</p>
            </div>
            <Link to="/buildings" className="text-xs font-semibold text-water-600 hover:underline inline-flex items-center gap-1">
              All Buildings <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {comparisonData.length === 0 ? (
            <EmptyState title="No buildings registered" description="Create a building to begin comparing consumption." />
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonData} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E3D8" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#666E62' }} />
                  <YAxis dataKey="name" type="category" width={135} tick={{ fontSize: 11, fill: '#363C34' }} />
                  <Tooltip formatter={(val) => [`${val} ${preferredUnit}`, '30d Consumption']} />
                  <Bar dataKey="usage" fill="#39462F" radius={[0, 8, 8, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-navy-900">Water-Saving Performance</h3>
              <p className="text-xs text-slate-500">Rule-based 0–100 score by building</p>
            </div>
            <Link to="/conservation-score" className="text-xs font-semibold text-water-600 hover:underline">
              Score Breakdown
            </Link>
          </div>
          {!summary?.conservation_summary?.length ? (
            <EmptyState title="No scores yet" description="Add buildings and readings to compute conservation scores." />
          ) : (
            <div className="space-y-3 flex-1 overflow-y-auto">
              {summary.conservation_summary.map((item) => (
                <div key={item.building_id} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to={`/buildings/${item.building_id}`}
                      className="text-sm font-semibold text-navy-900 hover:text-water-600 truncate"
                    >
                      {item.building_name}
                    </Link>
                    <StatusBadge value={item.category} />
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-water-500 to-tealx-500 rounded-full"
                        style={{ width: `${item.has_sufficient_data ? item.score : 0}%` }}
                      />
                    </div>
                    <span className="text-xs font-bold text-navy-900 tabular-nums w-12 text-right">
                      {item.has_sufficient_data ? `${item.score}%` : 'N/A'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Readings & Recent Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-base font-bold text-navy-900">Recent Water Readings</h3>
            <Link to="/readings" className="text-xs font-semibold text-water-600 hover:underline">
              View All
            </Link>
          </div>
          {!summary?.recent_readings?.length ? (
            <div className="p-6">
              <EmptyState title="No readings recorded" description="Log your first meter reading to see live entries here." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                  <tr>
                    <th className="text-left px-5 py-3 font-semibold">Date</th>
                    <th className="text-left px-5 py-3 font-semibold">Building / Meter</th>
                    <th className="text-right px-5 py-3 font-semibold">Usage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.recent_readings.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDate(r.reading_date)}
                      </td>
                      <td className="px-5 py-3">
                        <p className="font-semibold text-navy-900">{r.building_name}</p>
                        <p className="text-xs text-slate-500">{r.meter_name} ({r.meter_number})</p>
                      </td>
                      <td className="px-5 py-3 text-right font-bold text-water-700 tabular-nums whitespace-nowrap">
                        {formatWater(r.consumption, preferredUnit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-base font-bold text-navy-900">Recent Usage Alerts</h3>
            <Link to="/alerts" className="text-xs font-semibold text-water-600 hover:underline">
              Manage Alerts
            </Link>
          </div>
          {!summary?.recent_alerts?.length ? (
            <div className="p-6">
              <EmptyState title="No alerts triggered" description="All monitored buildings are within configured rules." />
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.recent_alerts.map((a) => (
                <div key={a.id} className="p-4 hover:bg-slate-50/70">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-navy-900">{alertTypeLabel(a.alert_type)}</span>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={a.severity} />
                      <StatusBadge value={a.status} />
                    </div>
                  </div>
                  <p className="text-xs font-semibold text-water-700 mt-1">{a.building_name}</p>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">{a.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
