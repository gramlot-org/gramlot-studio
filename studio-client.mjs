/** A dedicated worker owns one import and closes SQLite before replying. */
export async function loadStudioIndex(snapshot) {
    const worker = new Worker('/studio-worker.js',{type:'module'});
    try {
        return await new Promise((resolve,reject)=>{
            worker.onerror = event=>reject(new Error(event.message || 'Studio index worker failed to load'));
            worker.onmessageerror = ()=>reject(new Error('Cannot decode Studio index response'));
            worker.onmessage = ({data})=>{
                if (data.error !== undefined) reject(new Error(data.error));
                else resolve(data.snapshot);
            };
            worker.postMessage(snapshot);
        });
    } finally {
        worker.terminate();
    }
}
