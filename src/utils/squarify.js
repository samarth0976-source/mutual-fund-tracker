/**
 * Fills a rectangle with tiles sized by `value`, keeping them close to square.
 * Returns the items with x, y, width and height.
 */
export const squarify = (items, width, height) => {
    const total = items.reduce((sum, item) => sum + item.value, 0);
    if (!total || width <= 0 || height <= 0) return [];
    const scale = (width * height) / total;
    const queue = [...items].sort((a, b) => b.value - a.value).map(item => ({ item, area: item.value * scale }));
    const tiles = [];
    let [x, y, w, h] = [0, 0, width, height];

    const worst = (row, side) => {
        const sum = row.reduce((s, r) => s + r.area, 0);
        return Math.max(...row.map(r => Math.max((side ** 2 * r.area) / sum ** 2, sum ** 2 / (side ** 2 * r.area))));
    };

    while (queue.length) {
        const side = Math.min(w, h);
        const row = [queue.shift()];
        while (queue.length && worst([...row, queue[0]], side) <= worst(row, side)) row.push(queue.shift());

        const thickness = row.reduce((sum, r) => sum + r.area, 0) / side;
        let offset = 0;
        for (const { item, area } of row) {
            const length = area / thickness;
            tiles.push(w >= h
                ? { ...item, x, y: y + offset, width: thickness, height: length }
                : { ...item, x: x + offset, y, width: length, height: thickness });
            offset += length;
        }
        if (w >= h) [x, w] = [x + thickness, w - thickness];
        else [y, h] = [y + thickness, h - thickness];
    }
    return tiles;
};
