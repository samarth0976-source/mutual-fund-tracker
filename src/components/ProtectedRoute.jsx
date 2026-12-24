import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LoadError, Spinner } from './ui';

/** Pages about someone's own money and account. Everything else is open to visitors. */
const ProtectedRoute = () => {
    const { user, loading, connectionError, retry } = useAuth();
    const location = useLocation();

    if (loading) return <Spinner className="py-24" />;
    if (connectionError && !user) return <section className="card"><LoadError error={connectionError} onRetry={retry} /></section>;
    if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
    return <Outlet />;
};

export default ProtectedRoute;
