import { Droplet } from 'lucide-react';

export default function EmptyState({ icon: Icon = Droplet, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4 bg-white rounded-2xl border border-dashed border-slate-300">
      <div className="w-12 h-12 rounded-2xl bg-water-50 text-water-600 flex items-center justify-center mb-3">
        <Icon className="w-6 h-6" />
      </div>
      <h3 className="text-base font-semibold text-navy-900">{title}</h3>
      {description && <p className="text-sm text-slate-500 max-w-md mt-1">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
