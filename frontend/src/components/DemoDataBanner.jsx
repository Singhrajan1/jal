import { AlertCircle, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function DemoDataBanner() {
  const { user, demoStatus } = useAuth();
  if (!demoStatus?.has_demo_data) return null;

  const isAdmin = user?.role === 'admin';

  return (
    <div className="no-print mb-5 p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-950">
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm leading-relaxed">
          <p className="font-bold">Sample (Demo) Data Is Currently Active</p>
          <p className="text-amber-900/90 mt-0.5">
            Records marked <span className="font-semibold">[DEMO]</span> ({demoStatus.demo_buildings} building(s),{' '}
            {demoStatus.demo_readings} reading(s)) are example data for preview — not real measurements.
          </p>
        </div>
      </div>
      {isAdmin && (
        <Link
          to="/settings#data-management"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition shrink-0 self-start sm:self-center"
        >
          Manage / Remove Sample Data <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      )}
    </div>
  );
}
