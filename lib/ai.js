import axios from 'axios';

const percent = (value) => (value === null ? 'not available' : `${value}%`);

const buildPrompt = (fund) => `You explain Indian mutual funds to retail investors in plain language.
Use only the facts below. If something isn't listed, say it isn't available instead of guessing.
Do not tell the reader to buy, sell or hold.

Fund: ${fund.name}
Fund house: ${fund.fundHouse}
Category: ${fund.category} - ${fund.subCategory}
Risk level: ${fund.risk}
Size (AUM): ₹${fund.aum} crore
Expense ratio: ${percent(fund.expenseRatio)}
1 year return: ${percent(fund.return1y)}
3 year return, per year: ${percent(fund.return3y)}
5 year return, per year: ${percent(fund.return5y)}
Largest holdings: ${fund.holdings.slice(0, 10).map(h => `${h.name} (${h.allocation}%)`).join(', ') || 'not available'}

In 3-4 short paragraphs, cover past performance, what the fund invests in, its risks, and what kind of
investor it may suit. Plain text only, no headings or markdown.`;

export const createAi = ({ apiKey, model }) => ({
    isConfigured: Boolean(apiKey),
    analyzeFund: async (fund) => {
        const { data } = await axios.post(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            { contents: [{ parts: [{ text: buildPrompt(fund) }] }] },
            { headers: { 'x-goog-api-key': apiKey }, timeout: 45000 }
        );
        const text = data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
        if (!text) throw new Error(`Empty AI response (${data.candidates?.[0]?.finishReason || 'no reason given'})`);
        return text;
    }
});
