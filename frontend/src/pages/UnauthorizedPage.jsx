import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function UnauthorizedPage() {
  const { user } = useAuth();
  const homePath = user ? (user.role === 'admin' ? '/admin/dashboard' : '/staff/dashboard') : '/login';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center mb-4">
        <ShieldAlert className="w-8 h-8" />
      </div>
      <h1 className="text-3xl font-extrabold text-navy-900">403 — Unauthorized Access</h1>
      <p className="text-slate-600 mt-2 max-w-md">
        Your current role does not have permission to view this page or perform this operation.
      </p>
      <Link
        to={homePath}
        className="mt-6 px-5 py-2.5 rounded-xl bg-navy-900 text-white text-sm font-semibold hover:bg-navy-800 transition"
      >
        Go to Dashboard
      </Link>
    </div>
  );
}
