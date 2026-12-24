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

const toIpoPage = (id, ipo) => ({
    id,
    name: ipo.companyShortName || ipo.companyName,
    symbol: ipo.listing?.nseScripCode || ipo.listing?.bseScripCode || null,
    type: ipo.isSme ? 'SME' : 'Mainboard',
    status: ipo.status || null,
    sector: ipo.sector || null,
    about: ipo.aboutCompany?.aboutCompany || null,
    founded: ipo.aboutCompany?.yearFounded || null,
    managingDirector: ipo.aboutCompany?.managingDirector || null,
    strengths: ipo.pros || [],
    risks: ipo.cons || [],
    openDate: toDate(ipo.startDate),
    closeDate: toDate(ipo.endDate),
    allotmentDate: toDate(ipo.allotmentDate),
    listingDate: toDate(ipo.listingDate),
    minPrice: ipo.minPrice || null,
    maxPrice: ipo.maxPrice || null,
    issuePrice: ipo.issuePrice || null,
    lotSize: ipo.lotSize || null,
    minShares: ipo.minBidQuantity || ipo.minBidQty || null,
    issueSize: ipo.issueSize || null,
    faceValue: ipo.faceValue || null,
    registrar: ipo.registrar || null,
    allotmentUrl: /^https:\/\//.test(ipo.rtaLink || '') ? ipo.rtaLink : null,
    prospectusUrl: /^https:\/\//.test(ipo.documentUrl || '') ? ipo.documentUrl : null,
    listingPrice: ipo.listing?.listingPrice || null,
    subscription: (ipo.subscriptionRates || []).map(rate => ({ name: rate.categoryName || rate.category, times: rate.subscriptionRate })).filter(rate => rate.name && rate.times !== null),
    // In crore rupees
    financials: (ipo.financials || []).map(({ title, yearly }) => ({ title, yearly: Object.entries(yearly || {}) }))
});

export const createIpos = (cache) => {
    /** Adds the price band, lot size and closing date, which the list doesn't have. */
    const addDetails = async (ipo) => {
        try {
            const { value } = await cache.get(`ipo2:${ipo.id}`, DETAILS_TTL, async () => {
                const { ipoData } = await fetchNextData(`${IPO_URL}/${encodeURIComponent(ipo.id)}`);
                return {
                    minPrice: ipoData.minPrice || null,
                    maxPrice: ipoData.maxPrice || null,
                    lotSize: ipoData.lotSize || null,
                    minShares: ipoData.minBidQuantity || ipoData.minBidQty || null,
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

    const getIpos = () => cache.get('ipos2', LIST_TTL, async () => {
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
            closed: page.closedDataList.slice(0, MAX_CLOSED).map(toIpo),
            // Every recent listing, to see how demand turned out
            history: page.closedDataList.map(toIpo)
        };
    }, { persist: true });

    /** Everything about one IPO, for its own page. Null if there is no such IPO. */
    const getIpo = async (id) => {
        if (!/^[a-z0-9-]{3,120}$/i.test(id)) return null;
        const { value } = await cache.get(`ipo-page:${id}`, LIST_TTL, async () => {
            try {
                const { ipoData: ipo } = await fetchNextData(`${IPO_URL}/${encodeURIComponent(id)}`);
                return ipo ? toIpoPage(id, ipo) : null;
            } catch (error) {
                if (error.response?.status === 404) return null;
                throw error;
            }
        });
        return value;
    };

    return { getIpos, getIpo };
};
