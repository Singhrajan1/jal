const COLOR_MAP = {
  // Alert statuses
  New: 'bg-tomato-50 text-tomato-700 border-tomato-200',
  Acknowledged: 'bg-amber-50 text-amber-800 border-amber-200',
  Resolved: 'bg-sage-100 text-sage-800 border-sage-200',
  // Severities
  critical: 'bg-tomato-500 text-white border-tomato-600',
  high: 'bg-tomato-50 text-tomato-700 border-tomato-200',
  medium: 'bg-amber-50 text-amber-800 border-amber-200',
  low: 'bg-cream-200 text-ink-700 border-cream-300',
  // Meter & Device statuses
  Active: 'bg-sage-100 text-sage-800 border-sage-200',
  online: 'bg-sage-100 text-sage-800 border-sage-200',
  offline: 'bg-tomato-50 text-tomato-700 border-tomato-200',
  degraded: 'bg-amber-50 text-amber-800 border-amber-200',
  unknown: 'bg-cream-200 text-ink-600 border-cream-300',
  Inactive: 'bg-cream-200 text-ink-600 border-cream-300',
  inactive: 'bg-cream-200 text-ink-600 border-cream-300',
  Maintenance: 'bg-amber-50 text-amber-800 border-amber-200',
  // Tank & Pipeline statuses
  normal: 'bg-sage-100 text-sage-800 border-sage-200',
  approaching_full: 'bg-amber-50 text-amber-800 border-amber-200',
  full: 'bg-tomato-50 text-tomato-700 border-tomato-200',
  overflow: 'bg-tomato-500 text-white border-tomato-600',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  loss_detected: 'bg-tomato-500 text-white border-tomato-600',
  empty: 'bg-tomato-500 text-white border-tomato-600',
  no_data: 'bg-cream-200 text-ink-600 border-cream-300',
  invalid: 'bg-tomato-50 text-tomato-700 border-tomato-200',
  // Telemetry status
  accepted: 'bg-sage-100 text-sage-800 border-sage-200',
  duplicate: 'bg-cream-200 text-ink-700 border-cream-300',
  rejected: 'bg-tomato-50 text-tomato-700 border-tomato-200',
  delayed: 'bg-amber-50 text-amber-800 border-amber-200',
  // Data sources
  sensor: 'bg-sage-100 text-sage-800 border-sage-200',
  manual: 'bg-cream-200 text-ink-700 border-cream-300',
  simulation: 'bg-amber-50 text-amber-800 border-amber-200',
  import: 'bg-cream-200 text-ink-700 border-cream-300',
  // Roles
  admin: 'bg-ink-900 text-cream-100 border-ink-900',
  staff: 'bg-sage-100 text-sage-800 border-sage-200',
  // Score categories
  'Water Champion': 'bg-sage-100 text-sage-800 border-sage-200',
  'Good Conservation': 'bg-sage-50 text-sage-700 border-sage-200',
  'Needs Attention': 'bg-amber-50 text-amber-800 border-amber-200',
  'Critical Wastage Risk': 'bg-tomato-50 text-tomato-700 border-tomato-200',
  'Insufficient Data': 'bg-cream-200 text-ink-600 border-cream-300',
};

export default function StatusBadge({ value, label }) {
  const cls = COLOR_MAP[value] || 'bg-cream-200 text-ink-700 border-cream-300';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cls}`}>
      {label || String(value || '').replace(/_/g, ' ')}
    </span>
  );
}
