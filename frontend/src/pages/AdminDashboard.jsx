import { useEffect, useState } from 'react';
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
import { useToast } from '../context/ToastContext';
import { alertTypeLabel, formatDate, formatWater } from '../utils/format';

export default function AdminDashboard() {
  const { preferredUnit } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [trends, setTrends] = useState({ daily: [], monthly: [] });
  const [comparison, setComparison] = useState([]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [sumRes, trRes, cmpRes] = await Promise.all([
          api.get('/dashboard/summary'),
          api.get('/dashboard/consumption-trends?days=30'),
          api.get('/dashboard/building-comparison?days=30'),
        ]);
        if (!active) return;
        setSummary(sumRes.data);
        setTrends(trRes.data);
        setComparison(cmpRes.data);
      } catch (err) {
        toast.error(extractErrorMessage(err, 'Failed to load dashboard data.'));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [toast]);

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

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
        <StatCard
          title="Today's Water Consumption"
          value={formatWater(summary?.today_consumption || 0, preferredUnit)}
          subtitle={todaySubtitle}
          icon={Droplets}
          accent="water"
        />
        <StatCard
          title="Monthly Water Consumption"
          value={formatWater(summary?.monthly_consumption || 0, preferredUnit)}
          subtitle="Current calendar month total"
          icon={CalendarDays}
          accent="teal"
        />
        <StatCard
          title="Total Buildings Monitored"
          value={summary?.total_buildings ?? 0}
          subtitle="Active facilities tracked"
          icon={Building2}
          accent="navy"
        />
        <StatCard
          title="Total Water Meters"
          value={summary?.total_meters ?? 0}
          subtitle="Cumulative & direct meters"
          icon={Gauge}
          accent="water"
        />
        <StatCard
          title="Active Alerts"
          value={summary?.active_alerts ?? 0}
          subtitle="New & acknowledged conditions"
          icon={AlertTriangle}
          accent={(summary?.active_alerts || 0) > 0 ? 'rose' : 'emerald'}
        />
        <StatCard
          title="Water Conservation Score"
          value={summary?.conservation_score != null ? `${summary.conservation_score} / 100` : 'N/A'}
          subtitle={summary?.conservation_category || 'Insufficient Data'}
          icon={Award}
          accent="emerald"
        />
      </div>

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
                      <stop offset="5%" stopColor="#0284c7" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#0284c7" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => v.slice(5)} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip formatter={(val) => [`${val} ${preferredUnit}`, 'Consumption']} />
                  <Area type="monotone" dataKey="displayValue" stroke="#0284c7" strokeWidth={2.5} fill="url(#waterGrad)" />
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip formatter={(val) => [`${val} ${preferredUnit}`, 'Monthly Usage']} />
                  <Bar dataKey="displayValue" fill="#0d9488" radius={[8, 8, 0, 0]} />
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis dataKey="name" type="category" width={135} tick={{ fontSize: 11, fill: '#334155' }} />
                  <Tooltip formatter={(val) => [`${val} ${preferredUnit}`, '30d Consumption']} />
                  <Bar dataKey="usage" fill="#0f2847" radius={[0, 8, 8, 0]} />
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
