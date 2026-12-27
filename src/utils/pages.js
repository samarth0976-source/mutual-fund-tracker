import { Bookmark, Building2, Calculator, CandlestickChart, ChartNoAxesCombined, Compass, GitCompareArrows, Home, Layers, PieChart, Rocket, Settings, User } from 'lucide-react';

/** The main pages, in menu order. `terms` are other words people may search for. */
export const PAGES = [
    { path: '/', label: 'Home', icon: Home, terms: 'dashboard' },
    { path: '/finder', label: 'What to buy', icon: Compass, terms: 'recommend suggestions ideas what to buy best risk target stop loss plans' },
    { path: '/trade', label: 'Trade lab', icon: ChartNoAxesCombined, terms: 'options nifty 50 paper trading practice candles call put intraday forecast prediction live chart' },
    { path: '/market', label: 'Funds', icon: Layers, terms: 'mutual funds explore' },
    { path: '/stocks', label: 'Stocks', icon: CandlestickChart, terms: 'shares screener heatmap gainers losers' },
    { path: '/etf', label: 'ETFs', icon: Building2, terms: 'exchange traded gold' },
    { path: '/ipo', label: 'IPOs', icon: Rocket, terms: 'new issues listing' },
    { path: '/tools', label: 'Tools', icon: Calculator, terms: 'calculator sip lump sum goal withdrawal swp what if' },
    { path: '/portfolio', label: 'Portfolio', icon: PieChart, terms: 'investments holdings xirr' },
    { path: '/watchlist', label: 'Watchlist', icon: Bookmark, terms: 'saved' },
    { path: '/compare', label: 'Compare funds', icon: GitCompareArrows, terms: 'versus overlap' },
    { path: '/profile', label: 'Profile', icon: User, terms: 'account password subscription' },
    { path: '/settings', label: 'Settings', icon: Settings, terms: 'theme dark light install alerts notifications' }
];

export const LEGAL = [['Contact', '/contact'], ['Terms', '/terms'], ['Refunds', '/refunds'], ['Privacy', '/privacy']];
