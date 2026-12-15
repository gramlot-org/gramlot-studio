// Internal table names, bound values. Keep each statement below 999 variables.
export async function insertRows(db,table,rows) {
    if (!rows.length) return;
    const width = rows[0].length;
    const size = Math.floor(990/width);
    const tuple = '('+Array(width).fill('?').join(',')+')';
    for (let i=0;i<rows.length;i+=size) {
        const batch = rows.slice(i,i+size);
        await db.execute('INSERT INTO '+table+' VALUES '+Array(batch.length).fill(tuple).join(','),batch.flat());
    }
}
