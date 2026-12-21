import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Calculator, Save } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatWater } from '../utils/format';

export default function AddReadingPage() {
  const { user, preferredUnit } = useAuth();
  const isAdmin = user?.role === 'admin';
  const toast = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [buildings, setBuildings] = useState([]);
  const [meters, setMeters] = useState([]);
  const [selectedBuildingId, setSelectedBuildingId] = useState('');
  const [meterId, setMeterId] = useState('');
  const [readingValue, setReadingValue] = useState('');
  const [readingDate, setReadingDate] = useState(new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');
  const [isReset, setIsReset] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const [bRes, mRes] = await Promise.all([
          api.get('/buildings', { params: { page_size: 200 } }),
          api.get('/meters', { params: { page_size: 200 } }),
        ]);
        const bList = bRes.data.items || [];
        const mList = mRes.data.items || [];
        setBuildings(bList);
        setMeters(mList);
        if (bList.length > 0) {
          setSelectedBuildingId(String(bList[0].id));
          const firstMeter = mList.find((m) => m.building_id === bList[0].id);
          if (firstMeter) setMeterId(String(firstMeter.id));
        }
      } catch (err) {
        toast.error(extractErrorMessage(err, 'Failed to load buildings and meters.'));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [toast]);

  const buildingMeters = meters.filter((m) => String(m.building_id) === selectedBuildingId);
  const selectedMeter = meters.find((m) => String(m.id) === meterId);

  const handleBuildingChange = (newBId) => {
    setSelectedBuildingId(newBId);
    const match = meters.find((m) => String(m.building_id) === newBId);
    setMeterId(match ? String(match.id) : '');
  };

  // Live preview of calculated consumption
  let estimatedLitres = null;
  if (selectedMeter && readingValue !== '' && !Number.isNaN(Number(readingValue))) {
    const val = Number(readingValue);
    const mult = selectedMeter.unit === 'kL' ? 1000 : 1;
    if (selectedMeter.meter_type === 'Direct') {
      estimatedLitres = val * mult;
    } else if (isReset) {
      estimatedLitres = val * mult;
    } else if (selectedMeter.latest_reading_value != null) {
      estimatedLitres = (val - selectedMeter.latest_reading_value) * mult;
    } else {
      estimatedLitres = 0;
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!meterId) {
      toast.error('Please select a water meter.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/readings', {
        meter_id: Number(meterId),
        reading_value: Number(readingValue),
        reading_date: readingDate,
        remarks: remarks.trim() || null,
        is_reset: isAdmin ? isReset : false,
      });
      toast.success('Water reading logged and alerts evaluated.');
      navigate('/readings');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to save water reading.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Layout title="Add Water Reading">
        <LoadingSpinner />
      </Layout>
    );
  }

  return (
    <Layout title="Add Water Reading">
      <div className="max-w-2xl mx-auto">
        <Link to="/readings" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy-900 mb-5">
          <ArrowLeft className="w-4 h-4" /> Back to Water Readings
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-card">
          <h2 className="text-xl font-bold text-navy-900 mb-1">Log Daily Water Meter Reading</h2>
          <p className="text-sm text-slate-500 mb-6">
            Consumption is calculated automatically and checked against building usage rules
          </p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Building *</label>
                <select
                  required
                  value={selectedBuildingId}
                  onChange={(e) => handleBuildingChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
                >
                  <option value="">Select building...</option>
                  {buildings.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Water Meter *</label>
                <select
                  required
                  value={meterId}
                  onChange={(e) => setMeterId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
                >
                  <option value="">Select meter...</option>
                  {buildingMeters.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.meter_name} ({m.meter_number} • {m.unit})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedMeter && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-slate-500">Meter Type: </span>
                  <span className="font-bold text-navy-900">{selectedMeter.meter_type} ({selectedMeter.unit})</span>
                </div>
                <div>
                  <span className="text-slate-500">Previous Reading: </span>
                  <span className="font-bold text-navy-900">
                    {selectedMeter.latest_reading_value != null
                      ? `${selectedMeter.latest_reading_value} ${selectedMeter.unit} (${selectedMeter.latest_reading_date})`
                      : 'None (Baseline entry)'}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">
                  Meter Reading Value {selectedMeter ? `(${selectedMeter.unit})` : ''} *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  value={readingValue}
                  onChange={(e) => setReadingValue(e.target.value)}
                  placeholder="Enter meter reading"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Reading Date *</label>
                <input
                  type="date"
                  required
                  value={readingDate}
                  onChange={(e) => setReadingDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
                />
              </div>
            </div>

            {estimatedLitres !== null && (
              <div
                className={`p-4 rounded-xl border flex items-center gap-3 text-sm ${
                  estimatedLitres < 0
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-water-50 border-water-200 text-water-800'
                }`}
              >
                <Calculator className="w-5 h-5 shrink-0" />
                <div>
                  {estimatedLitres < 0 ? (
                    <p className="font-semibold">
                      Entered reading is lower than the previous reading ({selectedMeter.latest_reading_value} {selectedMeter.unit}).
                      {isAdmin ? ' Check Meter Reset below if the meter rolled over.' : ' Contact an admin for meter resets.'}
                    </p>
                  ) : (
                    <p>
                      Estimated Consumption:{' '}
                      <span className="font-bold">{formatWater(estimatedLitres, preferredUnit)}</span>
                      {selectedMeter?.latest_reading_value == null && selectedMeter?.meter_type === 'Cumulative'
                        ? ' (initial baseline reading)'
                        : ''}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1.5">Remarks (Optional)</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g., Morning check, tank cleaning, valve inspection..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
              />
            </div>

            {isAdmin && selectedMeter?.meter_type === 'Cumulative' && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={isReset}
                  onChange={(e) => setIsReset(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Record as Cumulative Meter Reset (Admin Only)
              </label>
            )}

            <div className="pt-4 flex items-center justify-end gap-3">
              <Link
                to="/readings"
                className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-water-600 to-tealx-600 text-white text-sm font-semibold shadow-sm hover:opacity-95 transition disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {submitting ? 'Saving Reading...' : 'Save Reading'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Layout>
  );
}
