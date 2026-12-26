/*
 * Vercel calls this twice a day, as set in vercel.json. It wakes the free backend, which then looks for
 * alerts to send. Waking can take a minute, but the backend goes on without us once the request arrives.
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
