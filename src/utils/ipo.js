import { formatNumber } from './format';

export const priceBand = ({ minPrice, maxPrice, issuePrice }) => {
    if (minPrice && maxPrice && minPrice !== maxPrice) return `₹${formatNumber(minPrice, 0)}–${formatNumber(maxPrice, 0)}`;
    const price = maxPrice || issuePrice;
    return price ? `₹${formatNumber(price, 0)}` : '—';
};

/** Rupees needed for a number of shares at the highest price. Null when something isn't known yet. */
export const costOf = (shares, { maxPrice, issuePrice }) => (shares && (maxPrice || issuePrice) ? shares * (maxPrice || issuePrice) : null);

/** Today's date in India as YYYY-MM-DD */
export const todayInIndia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
