import { Component } from 'react';

/** Shows a message instead of a blank page if something breaks while drawing it. */
class ErrorBoundary extends Component {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error) {
        console.error('Page error:', error);
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <div className="min-h-screen bg-background text-text flex flex-col items-center justify-center gap-4 p-6 text-center">
                <h1 className="text-xl font-bold">Something went wrong</h1>
                <p className="text-sm text-muted">The page may have been updated. Reloading usually fixes this.</p>
                <button onClick={() => window.location.reload()} className="px-5 py-2.5 rounded-xl bg-primary text-white font-medium">
                    Reload
                </button>
            </div>
        );
    }
}

export default ErrorBoundary;
