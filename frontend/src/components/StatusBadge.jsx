const COLOR_MAP = {
  // Alert statuses
  New: 'bg-rose-50 text-rose-700 border-rose-200',
  Acknowledged: 'bg-amber-50 text-amber-700 border-amber-200',
  Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  // Severities
  critical: 'bg-rose-100 text-rose-800 border-rose-300',
  high: 'bg-orange-50 text-orange-700 border-orange-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  low: 'bg-sky-50 text-sky-700 border-sky-200',
  // Meter statuses
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  Maintenance: 'bg-amber-50 text-amber-700 border-amber-200',
  // Roles
  admin: 'bg-navy-900 text-white border-navy-900',
  staff: 'bg-tealx-50 text-tealx-700 border-tealx-100',
  // Score categories
  'Water Champion': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Good Conservation': 'bg-tealx-50 text-tealx-700 border-tealx-100',
  'Needs Attention': 'bg-amber-50 text-amber-700 border-amber-200',
  'Critical Wastage Risk': 'bg-rose-50 text-rose-700 border-rose-200',
  'Insufficient Data': 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function StatusBadge({ value, label }) {
  const cls = COLOR_MAP[value] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      {label || value}
    </span>
  );
}
