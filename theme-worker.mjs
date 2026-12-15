import {openBrowserSQLite} from '@asqueel/asqueel-js/adapters/browser';
import {themeStore} from './theme-store.mjs';

// Theme data survives a replacement of the generated component index.
const database = 'gramlot-studio:themes';
self.onmessageerror = ()=>self.postMessage({error:'Cannot decode theme request'});
self.onmessage = async ({data})=>{
    try {
        const result = await navigator.locks.request(database,async ()=>{
            const adapter = await openBrowserSQLite(database);
            try {
                const store = await themeStore(adapter);
                if (data.operation==='list') return await store.listThemes();
                if (data.operation==='save') return await store.saveTheme(data.theme);
                if (data.operation==='examples') return await store.listExamples();
                if (data.operation==='saveExample') return await store.saveExample(data.example);
                throw Error('Unknown Studio operation');
            } finally { await adapter.close(); }
        });
        self.postMessage({result});
    } catch (error) {
        self.postMessage({error:error.message});
    }
};
