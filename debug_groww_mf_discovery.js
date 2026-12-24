import 'dotenv/config';
import axios from 'axios';

const API_KEY = process.env.GROWW_API_KEY;
const API_SECRET = process.env.GROWW_API_SECRET;
const HEADERS = {
    'Authorization': `Bearer ${API_KEY}`,
    'X-API-KEY': API_SECRET,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
};

const GROWW_SEARCH_URL = "https://groww.in/v1/api/search/v1/entity?app=false&page=0&q=";

async function discoverMF() {
    const name = "Quant Small Cap Fund";
    console.log(`Searching for: ${name}`);

    try {
        const searchResponse = await axios.get(`${GROWW_SEARCH_URL}${encodeURIComponent(name)}`, { headers: HEADERS });
        if (!searchResponse.data || searchResponse.data.content.length === 0) {
            console.log("Fund not found");
            return;
        }

        const fund = searchResponse.data.content[0];
        console.log("Fund Search Result:", JSON.stringify(fund, null, 2));

        const searchId = fund.search_id;
        const id = fund.id;

        // Potential endpoints to test
        const urls = [
            `https://groww.in/v1/api/data/mutual_fund/v1/schemes/${searchId}`,
            `https://groww.in/v1/api/mutual_fund_data/v1/schemes/${searchId}`,
            `https://groww.in/v1/api/data/mutual_fund/v1/schemes/${id}`,
            `https://groww.in/v1/api/mutual_fund_data/v1/schemes/${id}`,
            `https://groww.in/v1/api/data/mutual_fund/v1/scheme/${searchId}`, // singular
            `https://groww.in/v1/api/mutual_fund_data/v1/scheme/${searchId}` // singular
        ];

        for (const url of urls) {
            console.log(`\nTesting URL: ${url}`);
            try {
                const response = await axios.get(url, { headers: HEADERS });
                console.log("Status:", response.status);
                if (response.data) {
                    const keys = Object.keys(response.data);
                    console.log("Keys:", keys.join(", "));

                    // Check for holdings in various common fields
                    const holdings = response.data.holdings || response.data.portfolio_holdings || response.data.scheme_holdings;
                    if (holdings) {
                        console.log("!!! FOUND HOLDINGS !!!");
                        console.log("Count:", holdings.length);
                        console.log("Sample:", JSON.stringify(holdings[0], null, 2));
                    }
                }
            } catch (e) {
                console.log("Failed:", e.message);
                if (e.response) console.log("Status:", e.response.status);
            }
        }

    } catch (e) {
        console.log("Error:", e.message);
    }
}

discoverMF();
