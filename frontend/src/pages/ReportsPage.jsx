import { useCallback, useEffect, useState } from 'react';
import { Download, Printer, BarChart3 } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { alertTypeLabel, formatDate, formatWater } from '../utils/format';

const PIE_COLORS = ['#0284c7', '#0d9488', '#0f2847', '#38bdf8', '#14b8a6', '#f59e0b'];

export default function ReportsPage() {
  const { preferredUnit } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState('daily');
  const [buildings, setBuildings] = useState([]);
  const [buildingId, setBuildingId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState(null);

  useEffect(() => {
    api.get('/buildings', { params: { page_size: 200 } }).then((res) => setBuildings(res.data.items || [])).catch(() => {});
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (buildingId) params.building_id = buildingId;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      const res = await api.get(`/reports/${tab}`, { params });
      setReport(res.data);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to generate report.'));
    } finally {
      setLoading(false);
    }
  }, [tab, buildingId, startDate, endDate, toast]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExportCsv = async () => {
    try {
      const params = {};
      if (buildingId) params.building_id = buildingId;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      const res = await api.get('/reports/export', { params, responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `jalrakshak_report_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('CSV report downloaded.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to export CSV report.'));
    }
  };

  const toUnit = (val) =>
    preferredUnit === 'kL' ? Number(((val || 0) / 1000).toFixed(2)) : Number((val || 0).toFixed(1));

  const seriesRaw =
    tab === 'daily'
      ? report?.daily_series || []
      : tab === 'weekly'
      ? report?.weekly_series || []
      : report?.monthly_series || [];

  const chartSeries = seriesRaw.map((item) => ({
    label: item.date || item.period,
    value: toUnit(item.consumption),
  }));

  const buildingChartData = (report?.building_summary || []).map((b) => ({
    name: b.building_name,
    value: toUnit(b.total_consumption),
  }));

  return (
    <Layout title="Reports & Analytics">
      {/* Header & Exports */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Water Consumption Reports</h2>
          <p className="text-sm text-slate-500">
            Analyze daily, weekly, and monthly records with CSV export and print-ready summaries
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold shadow-sm hover:opacity-95"
          >
            <Download className="w-4 h-4" /> Download CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-navy-900 text-sm font-semibold hover:bg-slate-50"
          >
            <Printer className="w-4 h-4" /> Print Report
          </button>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="no-print bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card mb-6 space-y-4">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'daily', label: 'Daily Report' },
            { id: 'weekly', label: 'Weekly Report' },
            { id: 'monthly', label: 'Monthly Report' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
                tab === t.id
                  ? 'bg-navy-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={buildingId}
            onChange={(e) => setBuildingId(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="">All Authorized Buildings</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
            aria-label="Start date"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
            aria-label="End date"
          />
        </div>
      </div>

      {loading ? (
        <LoadingSpinner label="Generating report from database..." />
      ) : (
        <div className="space-y-6">
          {/* Summary Banner */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase font-bold tracking-wider text-slate-400">
                Report Window: {formatDate(report?.start_date)} — {formatDate(report?.end_date)}
              </p>
              <h3 className="text-2xl font-extrabold text-navy-900 mt-1 tabular-nums">
                Total Consumption: {formatWater(report?.total_consumption || 0, preferredUnit)}
              </h3>
            </div>
            <BarChart3 className="w-8 h-8 text-water-600" />
          </div>

          {/* Trend Line/Bar Chart */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
            <h3 className="text-base font-bold text-navy-900 mb-4 capitalize">
              {tab} Consumption Trend ({preferredUnit})
            </h3>
            {chartSeries.length === 0 ? (
              <EmptyState title="No consumption records in range" description="Adjust your date range or building filter." />
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  {tab === 'daily' ? (
                    <LineChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip formatter={(v) => [`${v} ${preferredUnit}`, 'Consumption']} />
                      <Line type="monotone" dataKey="value" stroke="#0284c7" strokeWidth={2.5} dot={{ r: 3 }} />
                    </LineChart>
                  ) : (
                    <BarChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip formatter={(v) => [`${v} ${preferredUnit}`, 'Consumption']} />
                      <Bar dataKey="value" fill="#0d9488" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Building Comparison Bar + Pie */}
          {buildingChartData.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
                <h3 className="text-base font-bold text-navy-900 mb-4">Building-Wise Consumption ({preferredUnit})</h3>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={buildingChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip formatter={(v) => [`${v} ${preferredUnit}`, 'Consumption']} />
                      <Bar dataKey="value" fill="#0f2847" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
                <h3 className="text-base font-bold text-navy-900 mb-4">Usage Share by Building</h3>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={buildingChartData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={95}
                        label
                      >
                        {buildingChartData.map((_, index) => (
                          <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => [`${v} ${preferredUnit}`, 'Usage']} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* Meter-wise Table (Daily report) */}
          {report?.meter_summary?.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
                <h3 className="text-base font-bold text-navy-900">Meter-Wise Consumption Summary</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                    <tr>
                      <th className="text-left px-5 py-3">Meter</th>
                      <th className="text-left px-5 py-3">Building</th>
                      <th className="text-left px-5 py-3">Type</th>
                      <th className="text-right px-5 py-3">Readings</th>
                      <th className="text-right px-5 py-3">Total Consumption</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.meter_summary.map((m) => (
                      <tr key={m.meter_id}>
                        <td className="px-5 py-3 font-semibold text-navy-900">
                          {m.meter_name} <span className="text-xs font-mono text-slate-400">({m.meter_number})</span>
                        </td>
                        <td className="px-5 py-3 text-slate-600">{m.building_name}</td>
                        <td className="px-5 py-3 text-slate-600">{m.meter_type} ({m.unit})</td>
                        <td className="px-5 py-3 text-right tabular-nums">{m.reading_count}</td>
                        <td className="px-5 py-3 text-right tabular-nums font-bold text-water-700">
                          {formatWater(m.total_consumption, preferredUnit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Alert History */}
          {report?.alert_history?.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
                <h3 className="text-base font-bold text-navy-900">Recent Alert History</h3>
              </div>
              <div className="divide-y divide-slate-100">
                {report.alert_history.map((a) => (
                  <div key={a.id} className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div>
                      <span className="font-bold text-navy-900">{a.building_name}</span>
                      <span className="text-slate-400 mx-2">•</span>
                      <span className="font-medium text-water-700">{alertTypeLabel(a.alert_type)}</span>
                      <p className="text-xs text-slate-500 mt-0.5">{a.description}</p>
                    </div>
                    <StatusBadge value={a.status} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Layout>
  );
}
