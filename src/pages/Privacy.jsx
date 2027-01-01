import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, Lock, Eye, Database, Bell, Mail, Globe } from 'lucide-react';

const Privacy = () => {
    const lastUpdated = "December 24, 2026";

    const sections = [
        {
            icon: <Database className="w-5 h-5" />,
            title: "Information We Collect",
            content: [
                "Account Information: Your email address, username and password when you create an account. The password is stored only in hashed form.",
                "Watchlists: The funds, stocks and ETFs you choose to save.",
                "Portfolio: The purchases, sales and SIPs you enter. We don't connect to your bank or broker.",
                "Price plans: The targets and stop-losses you save. Your answers in the finder are remembered on your device and used to find matches, but we don't save them.",
                "Alerts: Which alerts you want, the ones we sent in the last 90 days, and, if you turn on notifications, an address your browser gives us for this. The alert then travels encrypted through the service of your browser's maker, such as Google or Apple.",
                "Trade lab: Practice on past days stays on your device until you sign in. Then the days, trades and results are saved with your account, so that they follow you. You can delete them in the Trade lab. Orders you practise at live prices are saved with your account until you start again or delete it.",
                "Imported statements: Your device reads the PDF. We never receive the file, its password, your PAN, name, address or folio numbers. We save the funds, dates, units and prices, and a scrambled code that lets the next import recognise the same folio.",
                "Messages: What you send us through the contact page.",
                "Payments: The order numbers of your Pro payments.",
                "Connection Data: Your IP address, used briefly to limit repeated login attempts."
            ]
        },
        {
            icon: <Eye className="w-5 h-5" />,
            title: "How We Use Your Information",
            content: [
                "To provide and maintain our mutual fund tracking services.",
                "To save your watchlists and portfolio, and manage your Pro subscription.",
                "To answer the messages you send us."
            ]
        },
        {
            icon: <Shield className="w-5 h-5" />,
            title: "Data Security",
            content: [
                "Passwords are hashed with bcrypt, so we cannot read them.",
                "Data transmission is secured with HTTPS/TLS encryption.",
                "We never see your card or bank details. Cashfree processes all payments.",
                "Access to user data is strictly limited to authorized personnel."
            ]
        },
        {
            icon: <Globe className="w-5 h-5" />,
            title: "Third-Party Services",
            content: [
                "Groww, MFAPI, TradingView and Yahoo Finance: Our server gets market data from them. They receive no information about you.",
                "Cashfree: Receives your username, email and user ID when you pay for Pro.",
                "Google Gemini: Writes the fund analysis from public fund data. It receives no information about you.",
                "We do not sell your personal data to any third parties."
            ]
        },
        {
            icon: <Lock className="w-5 h-5" />,
            title: "Your Rights",
            content: [
                "Access: You can ask us for a copy of your personal data at any time.",
                "Correction: You can change your password on the Profile page, and ask us to correct anything else.",
                "Deletion: You can delete your account and all associated data from the Profile page."
            ]
        },
        {
            icon: <Bell className="w-5 h-5" />,
            title: "Cookies & Local Storage",
            content: [
                "We use local storage to save your authentication token for seamless login.",
                "Theme preferences (light/dark mode) are stored locally.",
                "No third-party tracking cookies are used.",
                "You can clear local storage by logging out or clearing browser data."
            ]
        }
    ];

    return (
        <div className="space-y-6 max-w-4xl mx-auto">
            {/* Header */}
            <div className="flex items-center gap-3 mb-6">
                <Link
                    to="/"
                    className="p-2 hover:bg-fill rounded-lg transition-colors"
                >
                    <ArrowLeft className="w-5 h-5 text-muted" />
                </Link>
                <div>
                    <h1 className="mb-2 font-display text-3xl font-semibold tracking-tight text-text lg:text-4xl">Privacy Policy</h1>
                    <p className="text-xs lg:text-sm text-muted">Last updated: {lastUpdated}</p>
                </div>
            </div>

            {/* Introduction */}
            <div className="bg-surface border border-border rounded-xl p-4 lg:p-6">
                <p className="text-sm lg:text-base text-muted leading-relaxed">
                    Welcome to <span className="text-primary font-semibold">FundX</span>. We are committed to protecting your privacy and ensuring the security of your personal information. This Privacy Policy explains how we collect, use, and safeguard your data when you use our mutual fund tracking application.
                </p>
            </div>

            {/* Sections */}
            <div className="space-y-4">
                {sections.map((section, index) => (
                    <div
                        key={index}
                        className="bg-surface border border-border rounded-xl p-4 lg:p-6"
                    >
                        <div className="flex items-center gap-3 mb-4">
                            <div className="p-2 bg-primary/10 rounded-lg text-primary">
                                {section.icon}
                            </div>
                            <h2 className="text-base lg:text-lg font-bold text-text">{section.title}</h2>
                        </div>
                        <ul className="space-y-2">
                            {section.content.map((item, i) => (
                                <li key={i} className="flex items-start gap-2 text-sm text-muted">
                                    <span className="text-primary mt-1">•</span>
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </div>

            {/* Children's Privacy */}
            <div className="bg-surface border border-border rounded-xl p-4 lg:p-6">
                <h2 className="text-base lg:text-lg font-bold text-text mb-3">Children's Privacy</h2>
                <p className="text-sm text-muted">
                    FundX is not intended for users under 13 years of age. We do not knowingly collect personal information from children. If you believe we have collected information from a child, please contact us immediately.
                </p>
            </div>

            {/* Changes to Policy */}
            <div className="bg-surface border border-border rounded-xl p-4 lg:p-6">
                <h2 className="text-base lg:text-lg font-bold text-text mb-3">Changes to This Policy</h2>
                <p className="text-sm text-muted">
                    We may update this Privacy Policy from time to time. We will notify you of any changes by posting the new Privacy Policy on this page and updating the "Last updated" date. Continued use of the app after changes constitutes acceptance of the updated policy.
                </p>
            </div>

            {/* Contact */}
            <div className="bg-primary/10 border border-primary/20 rounded-xl p-4 lg:p-6">
                <div className="flex items-center gap-3 mb-3">
                    <Mail className="w-5 h-5 text-primary" />
                    <h2 className="text-base lg:text-lg font-bold text-text">Contact Us</h2>
                </div>
                <p className="text-sm text-muted mb-3">
                    If you have any questions about this Privacy Policy or our data practices, please contact us:
                </p>
                <div className="space-y-1 text-sm">
                    <p className="text-muted"><Link to="/contact" className="text-primary hover:underline">Contact Page</Link></p>
                </div>
            </div>

            {/* Footer Links */}
            <div className="flex flex-wrap gap-4 justify-center text-sm text-muted py-4">
                <Link to="/terms" className="hover:text-primary transition-colors">Terms & Conditions</Link>
                <span>•</span>
                <Link to="/refunds" className="hover:text-primary transition-colors">Refund Policy</Link>
                <span>•</span>
                <Link to="/contact" className="hover:text-primary transition-colors">Contact Us</Link>
            </div>
        </div>
    );
};

export default Privacy;
