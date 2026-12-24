const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

export const formatNumber = (value, digits = 2) => (isNumber(value)
    ? value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : '—');

export const formatPrice = (value) => (isNumber(value) ? `₹${formatNumber(value)}` : '—');

/** For values already in crore, such as fund sizes */
export const formatCrore = (value) => (isNumber(value) ? `₹${formatNumber(value, 0)} Cr` : '—');

export const formatPercent = (value, digits = 2) => (isNumber(value) ? `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatNumber(Math.abs(value), digits)}%` : '—');

export const formatDate = (value) => {
    const date = new Date(value);
    return value && !isNaN(date)
        ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
        : '—';
};

export const formatUpdated = (value) => {
    const date = new Date(value);
    const time = date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    return date.toDateString() === new Date().toDateString() ? time : `${formatDate(value)}, ${time}`;
};

/** Whole rupees in the short form people use: ₹12.4 L, ₹3.05 Cr */
export const formatShortMoney = (value) => {
    if (!isNumber(value)) return '—';
    const [size, sign] = [Math.abs(value), value < 0 ? '−' : ''];
    if (size >= 1e12) return `${sign}₹${formatNumber(size / 1e12)} L Cr`;
    if (size >= 1e7) return `${sign}₹${formatNumber(size / 1e7)} Cr`;
    if (size >= 1e5) return `${sign}₹${formatNumber(size / 1e5)} L`;
    return `${sign}₹${formatNumber(size, 0)}`;
};

export const formatMoney = (value, digits = 0) => (isNumber(value) ? `${value < 0 ? '−' : ''}₹${formatNumber(Math.abs(value), digits)}` : '—');

/** With a plus or minus, for gains */
export const formatGain = (value, digits = 0) => (isNumber(value) ? `${value > 0 ? '+' : ''}${formatMoney(value, digits)}` : '—');

/** For market values in crore, which can reach lakhs of crore */
export const formatMarketCap = (crore) => (!isNumber(crore) ? '—' : crore >= 1e5 ? `₹${formatNumber(crore / 1e5)} L Cr` : formatCrore(crore));

export const formatUnits = (value) => (isNumber(value) ? value.toLocaleString('en-IN', { maximumFractionDigits: 3 }) : '—');
