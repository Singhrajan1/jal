import { useEffect, useState } from 'react';
import { Award, Calculator, CheckCircle2, Info } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { useToast } from '../context/ToastContext';

export default function ConservationScorePage() {
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [scoreData, setScoreData] = useState(null);
  const [selectedBuildingId, setSelectedBuildingId] = useState('');
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await api.get('/conservation/scores');
        setScoreData(res.data);
        const first = res.data?.buildings?.[0];
        if (first) {
          setSelectedBuildingId(String(first.building_id));
        }
      } catch (err) {
        toast.error(extractErrorMessage(err, 'Failed to load conservation scores.'));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [toast]);

  useEffect(() => {
    if (!selectedBuildingId) return;
    let active = true;
    setHistoryLoading(true);
    api
      .get(`/conservation/scores/${selectedBuildingId}`)
      .then((res) => {
        if (active) setHistory(res.data.history || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedBuildingId]);

  if (loading) {
    return (
      <Layout title="Water Conservation Score">
        <LoadingSpinner label="Computing rule-based conservation scores..." />
      </Layout>
    );
  }

  const buildings = scoreData?.buildings || [];
  const activeBuilding = buildings.find((b) => String(b.building_id) === selectedBuildingId) || buildings[0];

  return (
    <Layout title="Water Conservation Score">
      <div className="mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Transparent 0–100 Conservation Scoring</h2>
          <p className="text-sm text-slate-500">
            Calculated deterministically from limit compliance, period reduction, reading timeliness, and alert hygiene
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3 shadow-card flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Overall Score</p>
            <div className="flex items-center gap-2.5 mt-0.5">
              <span className="text-2xl font-extrabold text-navy-900 tabular-nums">
                {scoreData?.overall_score != null ? `${scoreData.overall_score} / 100` : 'N/A'}
              </span>
              <StatusBadge value={scoreData?.overall_category || 'Insufficient Data'} />
            </div>
          </div>
        </div>
      </div>

      {/* Documented Formula Box */}
      <div className="mb-6 bg-navy-900 text-white rounded-2xl p-5 shadow-card">
        <div className="flex items-start gap-3">
          <Calculator className="w-5 h-5 text-tealx-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold text-water-200">Transparent Scoring Formula (Non-AI)</h3>
            <p className="text-xs text-slate-200 leading-relaxed mt-1">{scoreData?.formula}</p>
          </div>
        </div>
      </div>

      {buildings.length === 0 ? (
        <EmptyState
          title="No buildings to score"
          description="Add buildings, meters, and daily readings to calculate conservation scores."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Building Selector List */}
          <div className="lg:col-span-4 space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">Buildings</h3>
            {buildings.map((b) => {
              const selected = String(b.building_id) === String(activeBuilding?.building_id);
              const hasData = b.score_breakdown?.has_sufficient_data;
              return (
                <button
                  key={b.building_id}
                  onClick={() => setSelectedBuildingId(String(b.building_id))}
                  className={`w-full text-left p-4 rounded-2xl border transition ${
                    selected
                      ? 'bg-water-50/70 border-water-500 shadow-card'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-sm text-navy-900 truncate">{b.building_name}</p>
                    <span className="text-base font-extrabold text-water-700 tabular-nums">
                      {hasData ? `${b.score}` : 'N/A'}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <StatusBadge value={b.category} />
                    <span className="text-[11px] text-slate-400">out of 100</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Building Breakdown & Chart */}
          <div className="lg:col-span-8 space-y-6">
            {activeBuilding && (
              <>
                <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                    <div>
                      <h3 className="text-lg font-bold text-navy-900">{activeBuilding.building_name}</h3>
                      <p className="text-xs text-slate-500">Score Breakdown &amp; Category</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-3xl font-extrabold text-navy-900 tabular-nums">
                        {activeBuilding.score_breakdown?.has_sufficient_data
                          ? `${activeBuilding.score}`
                          : 'N/A'}
                      </span>
                      <StatusBadge value={activeBuilding.category} />
                    </div>
                  </div>

                  {!activeBuilding.score_breakdown?.has_sufficient_data && (
                    <div className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                      <Info className="w-4 h-4 shrink-0" />
                      Insufficient reading data to calculate a reliable conservation score yet.
                    </div>
                  )}

                  <div className="space-y-4">
                    {[
                      { label: '1. Daily Limit Compliance', item: activeBuilding.score_breakdown.limit_compliance },
                      { label: '2. Period-over-Period Reduction', item: activeBuilding.score_breakdown.usage_reduction },
                      { label: '3. Timely Meter Readings', item: activeBuilding.score_breakdown.timely_readings },
                      { label: '4. Alert Hygiene', item: activeBuilding.score_breakdown.alert_hygiene },
                    ].map(({ label, item }) => {
                      const pct = item?.max_points ? Math.min(100, (item.points / item.max_points) * 100) : 0;
                      return (
                        <div key={label} className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-semibold text-navy-900">{label}</span>
                            <span className="font-bold text-water-700 tabular-nums">
                              {item?.points ?? 0} / {item?.max_points ?? 0} pts
                            </span>
                          </div>
                          <div className="mt-2 h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-water-500 to-tealx-500 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <p className="text-xs text-slate-500 mt-1.5">{item?.detail}</p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Rule-Based Suggestions */}
                  <div className="mt-6 pt-5 border-t border-slate-100">
                    <h4 className="text-sm font-bold text-navy-900 mb-2.5">Actionable Recommendations</h4>
                    <ul className="space-y-2">
                      {(activeBuilding.suggestions || []).map((sug, idx) => (
                        <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                          <CheckCircle2 className="w-4 h-4 text-tealx-600 shrink-0 mt-0.5" />
                          <span>{sug}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Historical Score Chart */}
                <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card">
                  <h3 className="text-base font-bold text-navy-900 mb-1">Historical Conservation Score Trend</h3>
                  <p className="text-xs text-slate-500 mb-4">Calculated score progression for {activeBuilding.building_name}</p>
                  {historyLoading ? (
                    <LoadingSpinner label="Loading historical scores..." />
                  ) : history.length === 0 ? (
                    <EmptyState title="No historical score entries" description="Scores will accumulate as daily calculations run." />
                  ) : (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={history}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => v.slice(5)} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                          <Tooltip formatter={(val) => [`${val} / 100`, 'Score']} />
                          <Line type="monotone" dataKey="score" stroke="#0d9488" strokeWidth={2.5} dot={{ r: 3 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Layout>
  );
}
