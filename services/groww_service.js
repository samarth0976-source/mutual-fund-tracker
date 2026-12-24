import 'dotenv/config';
import axios from 'axios';

const API_KEY = process.env.GROWW_API_KEY;
const API_SECRET = process.env.GROWW_API_SECRET;

const HEADERS = {
    'Authorization': `Bearer ${API_KEY}`,
    'X-API-KEY': API_SECRET,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
};

// Clean company name to improve search matches
const cleanName = (name) => {
    return name
        .replace(/\s(Ltd\.|Limited|LTD|LIMITED)\.?$/i, '')
        .replace(/\s\(India\)$/i, '')
        .replace(/[^a-zA-Z0-9\s]/g, '')
        .trim();
};

export const searchSymbol = async (companyName) => {
    try {
        const cleanedName = cleanName(companyName);
        const searchUrl = `https://groww.in/v1/api/search/v1/entity?app=false&page=0&q=${encodeURIComponent(cleanedName)}`;
        const response = await axios.get(searchUrl, { headers: HEADERS });

        if (response.data && response.data.content && response.data.content.length > 0) {
            // Prefer NSE script code
            const stock = response.data.content.find(item => item.nse_scrip_code) || response.data.content[0];
            return stock.nse_scrip_code || stock.search_id;
        }
        return null;
    } catch (error) {
        console.error(`Groww Search Error for ${companyName}:`, error.message);
        return null;
    }
};

export const fetchStockReturns = async (symbol) => {
    if (!symbol) return null;
    try {
        // Fetch 5 years of data to cover 3Y return
        // Using daily interval - removing intervalInMinutes to get daily candles
        const chartUrl = `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/${symbol}/daily?minimal=true`;
        console.log(`Fetching Chart: ${chartUrl}`);
        const response = await axios.get(chartUrl, { headers: HEADERS });

        if (response.data && response.data.candles && response.data.candles.length > 0) {
            const candles = response.data.candles; // [[time, close], ...]
            console.log(`Candles: ${candles.length}, Start: ${candles[0][0]}, End: ${candles[candles.length - 1][0]}`);

            // Sort candles by time just in case
            candles.sort((a, b) => a[0] - b[0]);

            const currentPrice = candles[candles.length - 1][1];
            const currentTime = candles[candles.length - 1][0];

            const getPriceAtTime = (targetTime) => {
                // Find candle closest to targetTime
                let closest = null;
                let minDiff = Infinity;

                for (const candle of candles) {
                    const diff = Math.abs(candle[0] - targetTime);
                    if (diff < minDiff) {
                        minDiff = diff;
                        closest = candle;
                    }
                }
                // If the closest candle is too far off (e.g. > 7 days), return null
                if (minDiff > 7 * 24 * 3600) return null;
                return closest ? closest[1] : null;
            };

            const oneMonthAgo = currentTime - (30 * 24 * 3600);
            const oneYearAgo = currentTime - (365 * 24 * 3600);
            const threeYearsAgo = currentTime - (3 * 365 * 24 * 3600);

            const price1m = getPriceAtTime(oneMonthAgo);
            const price1y = getPriceAtTime(oneYearAgo);
            const price3y = getPriceAtTime(threeYearsAgo);

            const calculateReturn = (current, old) => {
                if (!old) return null;
                return ((current - old) / old) * 100;
            };

            return {
                '1M': calculateReturn(currentPrice, price1m),
                '1Y': calculateReturn(currentPrice, price1y),
                '3Y': calculateReturn(currentPrice, price3y)
            };
        }
        return null;
    } catch (error) {
        console.error(`Groww Chart Error for ${symbol}:`, error.message);
        return null;
    }
};
