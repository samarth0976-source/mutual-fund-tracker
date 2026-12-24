const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

export const formatNumber = (value, digits = 2) => (isNumber(value)
    ? value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : '—');

export const formatPrice = (value) => (isNumber(value) ? `₹${formatNumber(value)}` : '—');

/** For values already in crore, such as fund sizes */
export const formatCrore = (value) => (isNumber(value) ? `₹${formatNumber(value, 0)} Cr` : '—');

export const formatPercent = (value) => (isNumber(value) ? `${value > 0 ? '+' : ''}${formatNumber(value)}%` : '—');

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
