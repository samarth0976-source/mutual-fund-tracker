import { lazy, useEffect } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import AppLayout from './components/Layout/AppLayout';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import Dashboard from './pages/Dashboard';
import Toaster from './components/Toaster';
import Login from './pages/Login';
import Signup from './pages/Signup';

const Compare = lazy(() => import('./pages/Compare'));
const Contact = lazy(() => import('./pages/Contact'));
const Etfs = lazy(() => import('./pages/Etfs'));
const Finder = lazy(() => import('./pages/Finder'));
const FundDetails = lazy(() => import('./pages/FundDetails'));
const IPO = lazy(() => import('./pages/IPO'));
const IpoDetails = lazy(() => import('./pages/IpoDetails'));
const Market = lazy(() => import('./pages/Market'));
const PaymentPage = lazy(() => import('./pages/PaymentPage'));
const PaymentStatus = lazy(() => import('./pages/PaymentStatus'));
const Portfolio = lazy(() => import('./pages/Portfolio'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Profile = lazy(() => import('./pages/Profile'));
const Refunds = lazy(() => import('./pages/Refunds'));
const Settings = lazy(() => import('./pages/Settings'));
const StockDetails = lazy(() => import('./pages/StockDetails'));
const Stocks = lazy(() => import('./pages/Stocks'));
const Terms = lazy(() => import('./pages/Terms'));
const Tools = lazy(() => import('./pages/Tools'));
const Watchlist = lazy(() => import('./pages/Watchlist'));

const ScrollToTop = () => {
    const { pathname } = useLocation();
    // The braces matter: scrollTo returns a promise in new browsers, which React would treat as a cleanup
    useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
    return null;
};

const NotFound = () => (
    <div className="py-20 text-center">
        <h1 className="mb-2 font-display text-3xl font-semibold">Page not found</h1>
        <p className="text-muted mb-6">This page doesn't exist or has moved.</p>
        <Link to="/" className="button-main">Go home</Link>
    </div>
);

const App = () => (
    <ErrorBoundary>
        <ThemeProvider>
            <AuthProvider>
                <BrowserRouter>
                    <ScrollToTop />
                    <Routes>
                        <Route path="/login" element={<Login />} />
                        <Route path="/signup" element={<Signup />} />

                        <Route element={<ProtectedRoute />}>
                            <Route element={<AppLayout />}>
                                <Route path="/" element={<Dashboard />} />
                                <Route path="/market" element={<Market />} />
                                <Route path="/etf" element={<Etfs />} />
                                <Route path="/fund/:code" element={<FundDetails />} />
                                <Route path="/stock/:name" element={<StockDetails />} />
                                <Route path="/ipo" element={<IPO />} />
                                <Route path="/ipo/:id" element={<IpoDetails />} />
                                <Route path="/watchlist" element={<Watchlist />} />
                                <Route path="/profile" element={<Profile />} />
                                <Route path="/settings" element={<Settings />} />
                                <Route path="/payment" element={<PaymentPage />} />
                                <Route path="/payment/status" element={<PaymentStatus />} />
                                <Route path="/portfolio" element={<Portfolio />} />
                                <Route path="/finder" element={<Finder />} />
                                <Route path="/stocks" element={<Stocks />} />
                                <Route path="/compare" element={<Compare />} />
                                <Route path="/tools" element={<Tools />} />
                            </Route>
                        </Route>

                        <Route element={<AppLayout />}>
                            <Route path="/contact" element={<Contact />} />
                            <Route path="/terms" element={<Terms />} />
                            <Route path="/refunds" element={<Refunds />} />
                            <Route path="/privacy" element={<Privacy />} />
                            <Route path="*" element={<NotFound />} />
                        </Route>
                    </Routes>
                    <Toaster />
                </BrowserRouter>
            </AuthProvider>
        </ThemeProvider>
    </ErrorBoundary>
);

export default App;
