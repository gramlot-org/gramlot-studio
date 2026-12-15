import {withBrowserIndex} from './browser-index.mjs';

self.onmessageerror = ()=>self.postMessage({error:'Cannot decode Studio index request'});
self.onmessage = async ({data})=>{
    try {
        const snapshot = await withBrowserIndex('component-designer',async index=>{
            await index.replace(data);
            return index.snapshot();
        });
        self.postMessage({snapshot});
    } catch (error) {
        self.postMessage({error:String(error)});
    }
};
