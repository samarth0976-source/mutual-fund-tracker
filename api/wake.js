/*
 * Vercel calls this at the times in vercel.json: every hour of a trading day from 7:30 am, and twice in the
 * afternoon of every day. It wakes the free backend, which then looks for alerts to send, and stays awake by
 * itself until trading is over. Waking can take a minute, but the backend goes on without us once the request arrives.
 */
const BACKEND = 'https://mutual-fund-tracker-t0ax.onrender.com';

export const maxDuration = 60;

export async function GET() {
    try {
        const response = await fetch(`${BACKEND}/api/alerts/check`, { signal: AbortSignal.timeout(55 * 1000) });
        return Response.json({ status: response.status });
    } catch {
        return Response.json({ status: 'waking' }, { status: 202 });
    }
}
