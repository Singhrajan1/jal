import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import Layout from '../components/Layout';
import LoadingSpinner from '../components/LoadingSpinner';
import { useToast } from '../context/ToastContext';

const BUILDING_TYPES = [
  'School',
  'College',
  'Office',
  'Residential Society',
  'Hospital',
  'Commercial Building',
  'Other',
];

export default function BuildingFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [staffList, setStaffList] = useState([]);
  const [form, setForm] = useState({
    name: '',
    address: '',
    building_type: 'School',
    floors: 1,
    assigned_staff_id: '',
    daily_usage_limit: 5000,
  });

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const usersRes = await api.get('/users');
        if (!active) return;
        setStaffList((usersRes.data || []).filter((u) => u.role === 'staff' && u.is_active));

        if (isEdit) {
          const bRes = await api.get(`/buildings/${id}`);
          if (!active) return;
          const b = bRes.data.building;
          setForm({
            name: b.name,
            address: b.address,
            building_type: b.building_type,
            floors: b.floors,
            assigned_staff_id: b.assigned_staff_id ? String(b.assigned_staff_id) : '',
            daily_usage_limit: b.daily_usage_limit,
          });
        }
      } catch (err) {
        toast.error(extractErrorMessage(err, 'Failed to load building form data.'));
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
    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        address: form.address.trim(),
        building_type: form.building_type,
        floors: Number(form.floors),
        assigned_staff_id: form.assigned_staff_id ? Number(form.assigned_staff_id) : null,
        daily_usage_limit: Number(form.daily_usage_limit),
      };
      if (isEdit) {
        await api.put(`/buildings/${id}`, payload);
        toast.success('Building updated successfully.');
      } else {
        await api.post('/buildings', payload);
        toast.success('Building created successfully.');
      }
      navigate('/buildings');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to save building.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Layout title={isEdit ? 'Edit Building' : 'Add Building'}>
        <LoadingSpinner />
      </Layout>
    );
  }

  return (
    <Layout title={isEdit ? 'Edit Building' : 'Add Building'}>
      <div className="max-w-2xl mx-auto">
        <Link to="/buildings" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy-900 mb-5">
          <ArrowLeft className="w-4 h-4" /> Back to Buildings
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-card">
          <h2 className="text-xl font-bold text-navy-900 mb-1">
            {isEdit ? 'Update Building Details' : 'Register New Building'}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            Configure daily water usage limits and assign facility staff for monitoring
          </p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1.5">Building Name *</label>
              <input
                type="text"
                required
                minLength={2}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., Main Academic Block"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-navy-900 mb-1.5">Address / Location *</label>
              <input
                type="text"
                required
                minLength={3}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="e.g., Sector 14, Campus North Wing"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Building Type *</label>
                <select
                  value={form.building_type}
                  onChange={(e) => setForm({ ...form, building_type: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
                >
                  {BUILDING_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Number of Floors *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={200}
                  value={form.floors}
                  onChange={(e) => setForm({ ...form, floors: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">
                  Daily Usage Limit (Litres) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  value={form.daily_usage_limit}
                  onChange={(e) => setForm({ ...form, daily_usage_limit: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-navy-900 mb-1.5">Assigned Staff Member</label>
                <select
                  value={form.assigned_staff_id}
                  onChange={(e) => setForm({ ...form, assigned_staff_id: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-water-500"
                >
                  <option value="">Unassigned</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.email})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-4 flex items-center justify-end gap-3">
              <Link
                to="/buildings"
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
                {submitting ? 'Saving...' : isEdit ? 'Update Building' : 'Create Building'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Layout>
  );
}
