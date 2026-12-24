import { useApi } from '../../hooks/useApi';
import { formatNumber } from '../../utils/format';
import { Return } from '../ui';

const Indices = ({ indices, hidden }) => (
    <ul className="flex flex-shrink-0" aria-hidden={hidden}>
        {indices.map(index => (
            <li key={index.ticker} className="flex items-center gap-2 whitespace-nowrap px-5 text-xs">
                <span className="text-muted">{index.name}</span>
                <span className="font-medium tabular-nums text-text">{formatNumber(index.price)}</span>
                <Return value={index.changePercent} />
            </li>
        ))}
    </ul>
);

/** Index prices moving slowly under the menu. They stop when pointed at. */
const Ticker = () => {
    const { data } = useApi('/market/indices', { refreshMs: 60 * 1000 });
    return (
        <div className="ticker-frame no-scrollbar flex h-9 items-center overflow-hidden border-b border-border bg-surface/60" aria-label="Market indices" role="region">
            {data && (
                <div className="ticker flex w-max">
                    <Indices indices={data.indices} />
                    <Indices indices={data.indices} hidden />
                </div>
            )}
        </div>
    );
};

export default Ticker;
