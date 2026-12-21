import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import { useToast } from '../context/ToastContext';

export default function MeterFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [buildings, setBuildings] = useState([]);
  const [form, setForm] = useState({
    meter_number: '',
    meter_name: '',
    building_id: '',
    installation_date: new Date().toISOString().slice(0, 10),
    meter_type: 'Cumulative',
    unit: 'L',
    status: 'Active',
  });

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const bRes = await api.get('/buildings', { params: { page_size: 200 } });
        if (!active) return;
        const bList = bRes.data.items || [];
        setBuildings(bList);

        if (isEdit) {
          const mRes = await api.get(`/meters/${id}`);
          if (!active) return;
          const m = mRes.data.meter;
          setForm({
            meter_number: m.meter_number,
            meter_name: m.meter_name,
            building_id: String(m.building_id),
            installation_date: m.installation_date,
            meter_type: m.meter_type,
            unit: m.unit,
            status: m.status,
          });
        } else if (bList.length > 0) {
          setForm((prev) => ({ ...prev, building_id: String(bList[0].id) }));
        }
      } catch (err) {
        toast.error(extractErrorMessage(err, 'Failed to load meter form.'));
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [id, isEdit, toast]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.building_id) {
      toast.error('Please select a building.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        meter_number: form.meter_number.trim(),
        meter_name: form.meter_name.trim(),
        building_id: Number(form.building_id),
      };
      if (isEdit) {
        await api.put(`/meters/${id}`, payload);
        toast.success('Water meter updated successfully.');
      } else {
        await api.post('/meters', payload);
        toast.success('Water meter registered successfully.');
      }
      navigate('/meters');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to save water meter.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Layout title={isEdit ? 'Edit Water Meter' : 'Add Water Meter'}>
        <LoadingSpinner />
      </Layout>
    );
  }

  return (
    <Layout title={isEdit ? 'Edit Water Meter' : 'Add Water Meter'}>
      <div className="max-w-2xl mx-auto">
        <Link to="/meters" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy-900 mb-5">
          <ArrowLeft className="w-4 h-4" /> Back to Water Meters
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-card">
          <h2 className="text-xl font-bold text-navy-900 mb-1">
            {isEdit ? 'Update Water Meter' : 'Register New Water Meter'}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            Supports cumulative odometer meters and direct flow meters (IoT-ready schema)
          </p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Meter ID / Number *</label>
                <input
                  type="text"
                  required
                  value={form.meter_number}
                  onChange={(e) => setForm({ ...form, meter_number: e.target.value })}
                  placeholder="e.g., WM-BLDG1-01"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Meter Name *</label>
                <input
                  type="text"
                  required
                  value={form.meter_name}
                  onChange={(e) => setForm({ ...form, meter_name: e.target.value })}
                  placeholder="e.g., Main Sump Supply"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Assigned Building *</label>
                <select
                  required
                  value={form.building_id}
                  onChange={(e) => setForm({ ...form, building_id: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
                >
                  <option value="">Select building...</option>
                  {buildings.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Installation Date *</label>
                <input
                  type="date"
                  required
                  value={form.installation_date}
                  onChange={(e) => setForm({ ...form, installation_date: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Meter Type *</label>
                <select
                  value={form.meter_type}
                  onChange={(e) => setForm({ ...form, meter_type: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
                >
                  <option value="Cumulative">Cumulative</option>
                  <option value="Direct">Direct</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Unit *</label>
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
                >
                  <option value="L">Litres (L)</option>
                  <option value="kL">Kilolitres (kL)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Status *</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Maintenance">Maintenance</option>
                </select>
              </div>
            </div>

            <div className="pt-4 flex items-center justify-end gap-3">
              <Link
                to="/meters"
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
                {submitting ? 'Saving...' : isEdit ? 'Update Meter' : 'Register Meter'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Layout>
  );
}
