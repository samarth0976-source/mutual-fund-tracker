import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LoadError, Spinner } from './ui';

const SLOW_MS = 4000;

const ConnectingScreen = () => {
    const [slow, setSlow] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => setSlow(true), SLOW_MS);
        return () => clearTimeout(timer);
    }, []);

    return (
        <Spinner className="min-h-screen bg-background p-6">
            {slow ? 'The server is waking up. This can take up to a minute.' : null}
        </Spinner>
    );
};

const ProtectedRoute = () => {
    const { user, loading, connectionError, retry } = useAuth();
    const location = useLocation();

    if (loading) return <ConnectingScreen />;
    if (connectionError && !user) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <LoadError error={connectionError} onRetry={retry} />
            </div>
        );
    }
    if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
    return <Outlet />;
};

export default ProtectedRoute;
