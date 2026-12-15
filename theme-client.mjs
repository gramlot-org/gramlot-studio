async function request(message) {
    const worker = new Worker('/theme-worker.js',{type:'module'});
    try {
        return await new Promise((resolve,reject)=>{
            worker.onerror = event=>reject(new Error(event.message || 'Theme worker failed to load'));
            worker.onmessageerror = ()=>reject(new Error('Cannot decode theme response'));
            worker.onmessage = ({data})=>{
                if (data.error !== undefined) reject(new Error(data.error));
                else resolve(data.result);
            };
            worker.postMessage(message);
        });
    } finally { worker.terminate(); }
}

export function listThemes() {
    return request({operation:'list'});
}

export function saveTheme(theme) {
    return request({operation:'save',theme});
}

export function listExamples() {
    return request({operation:'examples'});
}

export function saveExample(example) {
    return request({operation:'saveExample',example});
}
