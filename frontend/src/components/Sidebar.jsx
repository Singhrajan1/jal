import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Gauge,
  Droplets,
  Upload,
  AlertTriangle,
  Award,
  BarChart3,
  Lightbulb,
  Users,
  Settings,
  X,
  Activity,
  MapPin,
  Cylinder,
  Cpu,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Logo from './Logo';

export default function Sidebar({ open, onClose }) {
  const { user, organizationName } = useAuth();
  const isAdmin = user?.role === 'admin';

  const sections = [
    {
      label: 'Overview',
      items: [
        {
          to: isAdmin ? '/admin/dashboard' : '/staff/dashboard',
          label: 'Dashboard',
          icon: LayoutDashboard,
        },
        { to: '/live-monitor', label: 'Live Monitor', icon: Activity },
        { to: '/distribution', label: 'Distribution Map', icon: MapPin },
        { to: '/tanks', label: 'Water Tanks', icon: Cylinder },
      ],
    },
    {
      label: 'Infrastructure',
      items: [
        { to: '/buildings', label: 'Buildings', icon: Building2 },
        { to: '/meters', label: 'Water Meters', icon: Gauge },
        { to: '/devices', label: 'IoT Devices', icon: Cpu },
        { to: '/readings', label: 'Water Readings', icon: Droplets },
        ...(isAdmin ? [{ to: '/readings/import', label: 'Import Data', icon: Upload }] : []),
      ],
    },
    {
      label: 'Intelligence',
      items: [
        { to: '/alerts', label: 'Alerts & Sound', icon: AlertTriangle },
        { to: '/conservation-score', label: 'Conservation Score', icon: Award },
        { to: '/reports', label: 'Reports & Analytics', icon: BarChart3 },
        { to: '/tips', label: 'Water-Saving Tips', icon: Lightbulb },
      ],
    },
    {
      label: 'System',
      items: [
        ...(isAdmin ? [{ to: '/users', label: 'User Management', icon: Users }] : []),
        { to: '/settings', label: 'Settings', icon: Settings },
      ],
    },
  ];

  const linkClass = ({ isActive }) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] font-medium transition-colors ${
      isActive
        ? 'bg-sage-400 text-ink-900 font-semibold shadow-sm'
        : 'text-ink-600 hover:text-ink-900 hover:bg-cream-200/80'
    }`;

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-ink-900/40 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`no-print fixed lg:static inset-y-0 left-0 z-40 w-[256px] bg-cream-50 border-r border-cream-300/80 text-ink-900 flex flex-col shrink-0 transition-transform duration-200 ${
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-cream-300/70">
          <Logo size="sm" />
          <button
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-ink-500 hover:text-ink-900 hover:bg-cream-200"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-cream-300/60">
          <p className="text-[10px] uppercase tracking-[0.12em] text-ink-400 font-semibold">Workspace</p>
          <p className="text-xs font-semibold text-sage-800 truncate mt-0.5">{organizationName}</p>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {sections.map((sec) => (
            <div key={sec.label}>
              <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
                {sec.label}
              </p>
              <div className="space-y-0.5">
                {sec.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink key={item.to} to={item.to} className={linkClass} onClick={onClose}>
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-cream-300/70">
          <div className="rounded-xl bg-sage-50 border border-sage-200/80 px-3.5 py-2.5">
            <p className="text-[11px] font-bold text-sage-800 uppercase tracking-wider">IoT Ready Platform</p>
            <p className="text-[11px] text-sage-700 mt-0.5">SDG 6 • Clean Water &amp; Sanitation</p>
          </div>
        </div>
      </aside>
    </>
  );
}
