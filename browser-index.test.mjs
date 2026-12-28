import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import compilerWasm from '@asqueel/asqueel-compiler/wasm';
import {chromium} from 'playwright';
import {build} from 'esbuild';
import {openNodeSQLite} from '@asqueel/asqueel-js/adapters/node';
import {capture} from './component-designer.mjs';
import {studioIndex} from './studio-index.mjs';

test('Asqueel on Chromium retains the project index across workers and rolls back invalid replacements',async t=>{
    const dir = mkdtempSync(join(tmpdir(),'studio-index-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const path = join(dir,'source.sqlite');
    await capture(path);
    const adapter = openNodeSQLite(path);
    let snapshot;
    try {
        snapshot = await studioIndex(adapter).snapshot();
        const [{count}] = await adapter.query('SELECT count(*) AS count FROM parameter');
        assert.equal(snapshot.origins.length,count);
        assert.equal(snapshot.components.length, snapshot.components.some(c=>c.tag==='gramlot-navigation-list') ? 105 : 100);
        console.log('Captured components and parameter origins',snapshot.components.length,count);
    }
    finally { await adapter.close(); }
    if (snapshot.components.length===100) assert.equal(snapshot.origins.length,2879);
    const worker = await build({bundle:true,format:'esm',write:false,stdin:{
        resolveDir:fileURLToPath(new URL('.',import.meta.url)),
        contents:`
            import {withBrowserIndex} from './browser-index.mjs';
            self.onmessage = async ({data:{project,rows}})=>{
                try {
                    const value = await withBrowserIndex(project,async index=>{
                        if (rows) await index.replace(rows);
                        return {
                            data:await index.snapshot(),
                            button:await index.forComponent('gramlot-button'),
                            affected:await index.impact('gramlot-button','parameters','icon')
                        };
                    });
                    postMessage(value);
                } catch (error) { postMessage({error:String(error)}); }
            };`
    }});
    assert.ok(worker.outputFiles[0].text.includes(compilerWasm),'Missing Asqueel compiler WASM');
    const browser = await chromium.launch();
    t.after(()=>browser.close());
    const page = await browser.newPage();
    // Intercept the complete secure origin. No HTTP server or external requests.
    await page.route('**/*',route=>{
        switch (route.request().url()) {
            case 'https://studio.test/':return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
            case 'https://studio.test/index.js':return route.fulfill({contentType:'text/javascript',body:worker.outputFiles[0].text});
            case 'https://studio.test/wa-sqlite-async.wasm':return route.fulfill({contentType:'application/wasm',
                path:fileURLToPath(import.meta.resolve('wa-sqlite/dist/wa-sqlite-async.wasm'))});
            default:return route.abort();
        }
    });
    await page.goto('https://studio.test/');
    const run = (project,rows)=>page.evaluate(input=>new Promise((resolve,reject)=>{
        const w = new Worker('/index.js',{type:'module'});
        w.onerror = e=>{w.terminate();reject(Error(e.message));};
        w.onmessage = e=>{w.terminate();resolve(e.data);};
        w.postMessage(input);
    }),{project,rows});
    const initial = await run('one',snapshot);
    assert.equal(initial.error,undefined);
    assert.deepEqual(initial.data,snapshot);
    assert.equal(initial.button.length,4);
    assert.deepEqual(initial.affected.map(r=>r.tag),['gramlot-button','gramlot-drop-down-button','gramlot-menu-line','gramlot-toggle-button']);
    assert.deepEqual((await run('two')).data,{components:[],origins:[]});
    const invalid = await run('one',{components:[],origins:snapshot.origins.slice(0,1)});
    assert.match(invalid.error,/foreign key|constraint/i);
    await page.reload();
    assert.deepEqual(await run('one'),initial);
    const parallel = await Promise.all([run('one'),run('one')]);
    for (const result of parallel) assert.deepEqual(result,initial);
});
