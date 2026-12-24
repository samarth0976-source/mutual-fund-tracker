/** Sorts by a field, always leaving items without a value at the end. */
export const sortBy = (items, key, ascending) => [...items].sort((a, b) => {
    const [x, y] = [a[key], b[key]];
    const [xMissing, yMissing] = [x === null || x === undefined, y === null || y === undefined];
    if (xMissing || yMissing) return xMissing - yMissing;
    const order = typeof x === 'string' ? x.localeCompare(y) : x - y;
    return ascending ? order : -order;
});

export const matchesWords = (text, query) => {
    const lower = text.toLowerCase();
    return query.toLowerCase().split(/\s+/).every(word => lower.includes(word));
};
