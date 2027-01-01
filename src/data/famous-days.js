/*
 * Days to live through again. `before` is what people knew before 9:15 am. It, `kind` and `title` must not
 * give away what happened. `after` is shown when the day is over. `halt` is when trading was stopped for everyone.
 * Their candles are in famous-candles.json, made by research/famous-days.mjs.
 */
export const FAMOUS_DAYS = [
    {
        date: '2017-12-18', kind: 'Election', title: 'Gujarat counts its votes',
        before: 'Votes of the Gujarat and Himachal Pradesh elections are being counted from this morning. Exit polls pointed to wins for the BJP, and the market has already risen on them. Gujarat is the home state of the prime minister.',
        after: 'The first counts showed a close fight, and within minutes NIFTY was down 2.5%. Then the BJP moved ahead. By 10 am the whole fall was gone, and the day ended about half a percent higher.',
        source: ['Business Standard', 'https://www.business-standard.com/article/news-ians/equity-indices-end-volatile-day-in-green-sixth-lead-117121800622_1.html']
    },
    {
        date: '2018-09-21', kind: 'Banks', title: 'A Friday that starts calmly',
        before: 'It has been a weak September, and people worry about companies that lend money. The RBI has just shortened the term of the chief of Yes Bank. Apart from that, nothing is planned for today.',
        after: 'Around 1 pm shares of the home lender DHFL collapsed, and fear spread to everyone who lends. NIFTY went from 1% up to 3.3% down, much of it within minutes, and then won most of it back. It closed 0.8% lower, as if little had happened.',
        source: ['The Quint', 'https://www.thequint.com/news/business/indian-markets-panic-stocks-crash']
    },
    {
        date: '2019-05-23', kind: 'Election', title: 'The country has voted',
        before: 'The votes of the general election are being counted. Exit polls promised a clear win for the government, and NIFTY has risen on that hope. This week\'s options end today.',
        after: 'The hope came true, and NIFTY passed 12,000 for the first time. Then those who had bought early took their profit. From its top it fell more than 3%, and it closed lower on the very news that it had been waiting for.',
        source: ['Business Today', 'https://businesstoday.in/markets/stocks/story/lok-sabha-election-results-2019-sensex-nifty-log-losses-first-time-on-a-result-day-201115-2019-05-23']
    },
    {
        date: '2019-09-20', kind: 'Policy', title: 'A press conference in Goa',
        before: 'The economy is slowing down, and NIFTY has closed at its lowest in seven months. The finance minister speaks to the press this morning, before a meeting about GST.',
        after: 'The minister cut the tax on company profits from 30% to 22%, and nobody had expected it. NIFTY rose 5.3%, its best day in ten years. Whoever had sold calls that morning learnt why they are dangerous.',
        source: ['Business Standard', 'https://www.business-standard.com/amp/article/markets/markets-clock-best-day-in-10-yrs-after-sharp-slash-in-corporate-tax-rates-119092000901_1.html']
    },
    {
        date: '2020-03-13', kind: 'Covid', title: 'Friday the 13th', halt: ['09:25', '10:20'],
        before: 'Yesterday NIFTY fell 8%, after the coronavirus was declared a pandemic. Overnight, markets in America had one of their worst days ever. If NIFTY falls 10% today, trading stops for everyone.',
        after: 'Within minutes NIFTY was down 10%, and trading stopped for 45 minutes, for the first time in over ten years. When it opened again, everything turned. NIFTY closed about 4% higher, one of the greatest recoveries ever.',
        source: ['Business Standard', 'https://www.business-standard.com/amp/article/markets/market-rebounds-as-bulls-deliver-knockout-punch-after-opening-hour-shocker-120031301730_1.html']
    },
    {
        date: '2020-03-23', kind: 'Covid', title: 'The country closes', halt: ['10:00', '10:55'],
        before: 'Yesterday all of India stayed at home for a day. Now trains have stopped, and many districts are locked down. Markets around the world are falling again. If NIFTY falls 10% today, trading stops for everyone.',
        after: 'Trading stopped after a fall of 10%, like ten days before. But this time nobody came to buy. NIFTY lost 13%, its worst day ever. It was also the lowest close of the whole crash. A year later NIFTY had nearly doubled.',
        source: ['Business Standard', 'https://www.business-standard.com/article/pti-stories/in-worst-ever-market-crash-sensex-tumbles-about-4-000-pts-as-india-goes-into-lockdown-120032301168_1.html']
    },
    {
        date: '2020-04-07', kind: 'Covid', title: 'Two weeks into the lockdown',
        before: 'Yesterday was a holiday here, while markets elsewhere rose strongly, as the virus seems to slow down in Italy and Spain. India is in its second week of lockdown, and the VIX is still above 50.',
        after: 'NIFTY opened 4% higher, and many thought that was it. It kept rising until the last minutes and gained 8.8%, its best day since 2009.',
        source: ['Business Standard', 'https://www.business-standard.com/amp/article/markets/market-fights-back-coronavirus-pessimism-with-biggest-gain-since-2009-120040701699_1.html']
    },
    {
        date: '2021-02-01', kind: 'Budget', title: 'The first Budget since Covid',
        before: 'NIFTY has been falling for a week. Many fear a new tax to pay for the pandemic. The Budget speech starts at 11 am.',
        after: 'There was no Covid tax, but a plan to take bad loans off the banks. NIFTY climbed from the speech until the close and gained 4.7%, one of the best Budget days ever.',
        source: ['Business Standard', 'https://www.business-standard.com/amp/article/markets/bad-bank-no-covid-cess-why-sensex-zoomed-2-300-pts-post-budget-proposals-121020100762_1.html']
    },
    {
        date: '2022-02-24', kind: 'World', title: 'News from Ukraine',
        before: 'This morning Russia began to attack Ukraine. NIFTY has already fallen six days in a row, and oil is getting expensive. This month\'s options end today.',
        after: 'There was no rescue that day. NIFTY opened 3% lower, drifted for hours, and fell again in the last hour. It lost 4.8%. With options that ended the same afternoon, every wrong guess went to zero.',
        source: ['Business Standard', 'https://www.business-standard.com/amp/article/markets/markets-tank-as-russia-attacks-ukraine-sensex-nifty-plunge-over-4-7-122022500020_1.html']
    },
    {
        date: '2023-02-01', kind: 'Budget', title: 'A Budget and a storm',
        before: 'The Budget speech starts at 11 am, and people hope for lower income taxes. At the same time, shares of the Adani companies have been falling for a week, since a report by a short seller.',
        after: 'Income taxes did come down, and NIFTY was 1.6% up at lunch. Then Adani shares fell again, Adani Enterprises by more than a quarter. In two hours NIFTY went to almost 2% down, and it closed close to where it had started.',
        source: ['Business Today', 'https://www.businesstoday.in/markets/stocks/story/adani-effect-how-two-stocks-changed-the-direction-of-sensex-nifty-on-budget-day-368544-2023-02-01']
    },
    {
        date: '2024-06-04', kind: 'Election', title: 'Everyone is sure',
        before: 'The votes of the general election are being counted. Exit polls promised a landslide for the government, and yesterday NIFTY jumped more than 3% to a record on them.',
        after: 'The governing party missed a majority of its own. NIFTY was down almost 9% by 12:30 and closed 5.9% lower, its worst day in four years. All of yesterday\'s gain was gone, and more.',
        source: ['Business Standard', 'https://www.business-standard.com/markets/news/stock-market-live-updates-june-4-sensex-nifty-lok-sabha-election-results-2024-psu-stocks-nse-124060400081_1.html']
    },
    {
        date: '2025-04-07', kind: 'Trade', title: 'Tariffs for the whole world',
        before: 'America has announced tariffs on goods from almost every country, and China has answered with its own. Markets across Asia are crashing this morning.',
        after: 'NIFTY opened 5% lower, and that was nearly the lowest price of the day. It closed 3.2% down, its worst day in ten months. Still, whoever sold in panic at the opening sold at the worst moment.',
        source: ['Business Standard', 'https://www.business-standard.com/amp/markets/news/sensex-posts-worst-fall-in-10-months-tanks-2-226-pts-on-trump-tariff-woes-125040700713_1.html']
    },
    {
        date: '2025-05-12', kind: 'World', title: 'The fighting stops',
        before: 'After four days of fighting, India and Pakistan agreed on a ceasefire on Saturday. America and China are talking about their tariffs.',
        after: 'America and China cut their tariffs for 90 days on top of it. NIFTY opened higher, hardly ever looked back, and gained 3.8%, its best day in four years.',
        source: ['Business Standard', 'https://www.business-standard.com/markets/news/sensex-nifty-log-best-day-in-4-yrs-on-india-pak-truce-us-china-trade-deal-125051200707_1.html']
    },
    {
        date: '2026-02-01', kind: 'Budget', title: 'The market opens on a Sunday',
        before: 'The Budget is presented on a Sunday this year, so the exchanges open for it. The speech starts at 11 am.',
        after: 'The Budget raised the tax on trading futures and options. NIFTY fell almost 3% soon after the news, and closed 2% lower. You pay that higher tax on every option you sell here.',
        source: ['Business Today', 'https://www.businesstoday.in/union-budget/story/budget-2026-stock-market-sensex-nifty-plunge-2-after-stt-hike-on-fo-trades-513924-2026-02-01']
    },
    {
        date: '2026-02-03', kind: 'Trade', title: 'Good news overnight',
        before: 'Last night America cut its tariff on Indian goods to 18%, as part of a trade deal. This week\'s options end today.',
        after: 'NIFTY opened over 1,200 points higher, and that was the best price of the day. Within an hour half of the gain was gone. It closed 2.5% up, and yet many who bought calls at the opening lost their money.',
        source: ['Zerodha', 'https://aftermarketreport.zerodha.com/p/nifty-ends-above-25700-after-usindia']
    }
];
