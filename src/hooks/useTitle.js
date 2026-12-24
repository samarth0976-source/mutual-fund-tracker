import { useEffect } from 'react';

/** Sets the browser tab's title while a page is open */
export const useTitle = (title) => {
    useEffect(() => {
        if (title) document.title = `${title} · FundX`;
        return () => { document.title = 'FundX: funds, stocks and your portfolio'; };
    }, [title]);
};
