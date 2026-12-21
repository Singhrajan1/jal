import { Menu, LogOut, Bell, Droplets } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import StatusBadge from './StatusBadge';

export default function Navbar({ onMenuClick, title }) {
  const { user, logout, preferredUnit } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <header className="no-print h-16 bg-white border-b border-slate-200/80 px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-bold text-navy-900 truncate">{title || 'JalRakshak'}</h1>
      </div>

      <div className="flex items-center gap-3">
        <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-water-50 text-water-700 text-xs font-semibold border border-water-100">
          <Droplets className="w-3.5 h-3.5" /> Unit: {preferredUnit}
        </span>

        <Link
          to="/alerts"
          className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition"
          title="Usage Alerts"
        >
          <Bell className="w-5 h-5" />
        </Link>

        <div className="hidden md:flex items-center gap-2.5 pl-2 border-l border-slate-200">
          <div className="text-right leading-tight">
            <p className="text-sm font-semibold text-navy-900">{user?.full_name}</p>
            <p className="text-xs text-slate-500">{user?.email}</p>
          </div>
          <StatusBadge value={user?.role} label={user?.role === 'admin' ? 'Admin' : 'Staff'} />
        </div>

        <button
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold text-slate-700 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 transition"
          title="Logout"
        >
          <LogOut className="w-4 h-4" />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
}
