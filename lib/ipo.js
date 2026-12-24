import { fetchNextData, mapLimit } from './http.js';

const IPO_URL = 'https://groww.in/ipo';
const LIST_TTL = 30 * 60 * 1000;
const DETAILS_TTL = 3 * 60 * 60 * 1000;
const MAX_CLOSED = 30;

const toDate = (value) => {
    if (!value) return null;
    const date = new Date(value);
    // Dates are for India, wherever the server runs
    return isNaN(date) ? null : date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
};

const toIpo = (item) => ({
    id: item.searchId,
    name: item.companyName,
    symbol: item.symbol,
    type: item.isSme ? 'SME' : 'Mainboard',
    openDate: toDate(item.openingDate || item.bidStartTimestamp),
    closeDate: toDate(item.closingDate || item.bidEndTimestamp),
    listingDate: toDate(item.listingTimestamp),
    issuePrice: item.issuePrice || null,
    // 0 means there is no figure yet
    subscription: item.overallSubscription || null,
    isListed: Boolean(item.isListed),
    listingPrice: item.listingPrice ?? null,
    listingGain: item.listingReturn ?? null
});

export const createIpos = (cache) => {
    /** Adds the price band, lot size and closing date, which the list doesn't have. */
    const addDetails = async (ipo) => {
        try {
            const { value } = await cache.get(`ipo:${ipo.id}`, DETAILS_TTL, async () => {
                const { ipoData } = await fetchNextData(`${IPO_URL}/${encodeURIComponent(ipo.id)}`);
                return {
                    minPrice: ipoData.minPrice || null,
                    maxPrice: ipoData.maxPrice || null,
                    lotSize: ipoData.lotSize || null,
                    issueSize: ipoData.issueSize || null,
                    openDate: toDate(ipoData.startDate),
                    closeDate: toDate(ipoData.endDate),
                    listingDate: toDate(ipoData.listingDate)
                };
            });
            return {
                ...ipo,
                ...value,
                openDate: value.openDate || ipo.openDate,
                closeDate: value.closeDate || ipo.closeDate,
                listingDate: value.listingDate || ipo.listingDate
            };
        } catch (error) {
            console.warn(`No details for IPO ${ipo.id}:`, error.message);
            return ipo;
        }
    };

    const getIpos = () => cache.get('ipos', LIST_TTL, async () => {
        const page = await fetchNextData(IPO_URL);
        if (![page.openDataList, page.closedDataList, page.upcomingDataList].every(Array.isArray)) {
            throw new Error('The IPO page has changed');
        }

        const upcoming = page.upcomingDataList.map(toIpo);
        const [ongoing, scheduled] = await Promise.all([
            mapLimit(page.openDataList.map(toIpo), 4, addDetails),
            mapLimit(upcoming.filter(ipo => ipo.openDate), 4, addDetails)
        ]);

        return {
            ongoing,
            upcoming: [
                ...scheduled.sort((a, b) => a.openDate.localeCompare(b.openDate)),
                ...upcoming.filter(ipo => !ipo.openDate)
            ],
            closed: page.closedDataList.slice(0, MAX_CLOSED).map(toIpo)
        };
    }, { persist: true });

    return { getIpos };
};
