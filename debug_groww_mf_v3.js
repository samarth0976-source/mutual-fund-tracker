import 'dotenv/config';
import axios from 'axios';

const API_KEY = process.env.GROWW_API_KEY;
const API_SECRET = process.env.GROWW_API_SECRET;
const HEADERS = {
    'Authorization': `Bearer ${API_KEY}`,
    'X-API-KEY': API_SECRET,
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
};

const GROWW_SEARCH_URL = "https://groww.in/v1/api/search/v1/entity?app=false&page=0&q=";

async function testPortfolio() {
    const name = "Quant Small Cap Fund";
    console.log(`Searching for: ${name}`);

    try {
        const searchResponse = await axios.get(`${GROWW_SEARCH_URL}${encodeURIComponent(name)}`, { headers: HEADERS });
        if (!searchResponse.data || searchResponse.data.content.length === 0) {
            console.log("Fund not found");
            return;
        }

        const fund = searchResponse.data.content[0];
        const slug = fund.search_id;
        console.log(`Found fund: ${slug}`);

        // Try portfolio endpoint
        const url = `https://groww.in/v1/api/data/mutual_fund/v1/scheme/${slug}/portfolio`;
        console.log(`Testing URL: ${url}`);

        try {
            const response = await axios.get(url, { headers: HEADERS });
            console.log("Status:", response.status);
            if (response.data) {
                console.log("Keys:", Object.keys(response.data));
                if (response.data.holdings) {
                    console.log(`Found ${response.data.holdings.length} holdings`);
                    console.log("First:", JSON.stringify(response.data.holdings[0], null, 2));
                }
            }
        } catch (e) {
            console.log("Failed:", e.message);
            if (e.response) console.log("Status:", e.response.status);
        }

    } catch (e) {
        console.log("Error:", e.message);
    }
}

testPortfolio();
