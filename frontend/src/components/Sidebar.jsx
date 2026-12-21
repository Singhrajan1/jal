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
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Logo from './Logo';

export default function Sidebar({ open, onClose }) {
  const { user, organizationName } = useAuth();
  const isAdmin = user?.role === 'admin';

  const navItems = [
    {
      to: isAdmin ? '/admin/dashboard' : '/staff/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
    },
    { to: '/buildings', label: 'Buildings', icon: Building2 },
    { to: '/meters', label: 'Water Meters', icon: Gauge },
    { to: '/readings', label: 'Water Readings', icon: Droplets },
    ...(isAdmin ? [{ to: '/readings/import', label: 'Import Data', icon: Upload }] : []),
    { to: '/alerts', label: 'Usage Alerts', icon: AlertTriangle },
    { to: '/conservation-score', label: 'Conservation Score', icon: Award },
    { to: '/reports', label: 'Reports & Analytics', icon: BarChart3 },
    { to: '/tips', label: 'Water-Saving Tips', icon: Lightbulb },
    ...(isAdmin ? [{ to: '/users', label: 'User Management', icon: Users }] : []),
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  const linkClass = ({ isActive }) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
      isActive
        ? 'bg-gradient-to-r from-water-600 to-tealx-600 text-white shadow-sm'
        : 'text-slate-300 hover:text-white hover:bg-white/10'
    }`;

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-navy-950/60 lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`no-print fixed lg:static inset-y-0 left-0 z-40 w-64 bg-navy-900 text-white flex flex-col shrink-0 transition-transform duration-200 ${
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-white/10">
          <Logo light size="sm" />
          <button
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-white/10">
          <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Workspace</p>
          <p className="text-xs font-medium text-water-200 truncate mt-0.5">{organizationName}</p>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} className={linkClass} onClick={onClose}>
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-xs text-slate-400">
          <p className="font-semibold text-slate-200">SDG 6 Aligned</p>
          <p className="mt-0.5">Clean Water &amp; Sanitation</p>
        </div>
      </aside>
    </>
  );
}
