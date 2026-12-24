import { useEffect } from 'react';

const DEFAULT_TITLE = 'FundX: funds, stocks and your portfolio';
const descriptionTag = document.querySelector('meta[name="description"]');
const defaultDescription = descriptionTag?.content;
// The website's own address, wherever this copy of it runs
const siteUrl = document.querySelector('meta[property="og:url"]')?.content.replace(/\/+$/, '');

/** Sets the browser tab's title and what search engines show, while a page is open */
export const useTitle = (title, description) => {
    useEffect(() => {
        if (title) document.title = `${title} · FundX`;
        if (description && descriptionTag) descriptionTag.content = description;

        // Filters and tabs change the address but not the page
        const link = document.head.querySelector('link[rel="canonical"]') || document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'canonical' }));
        link.href = siteUrl + window.location.pathname;
        return () => {
            document.title = DEFAULT_TITLE;
            if (descriptionTag) descriptionTag.content = defaultDescription;
        };
    }, [title, description]);
};
