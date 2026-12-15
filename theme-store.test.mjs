import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {build} from 'esbuild';

test('Theme Designer saves independent TYTX drafts across worker restarts and page reload',async t=>{
    const worker = await build({bundle:true,format:'esm',write:false,
        entryPoints:[fileURLToPath(new URL('./theme-worker.mjs',import.meta.url))]});
    const browser = await chromium.launch();
    t.after(()=>browser.close());
    const page = await browser.newPage();
    await page.route('**/*',route=>{
        switch (route.request().url()) {
            case 'https://studio.test/':return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
            case 'https://studio.test/theme-client.mjs':return route.fulfill({contentType:'text/javascript',
                path:fileURLToPath(new URL('./theme-client.mjs',import.meta.url))});
            case 'https://studio.test/theme-worker.js':return route.fulfill({contentType:'text/javascript',
                body:worker.outputFiles[0].text});
            case 'https://studio.test/wa-sqlite-async.wasm':return route.fulfill({contentType:'application/wasm',
                path:fileURLToPath(import.meta.resolve('wa-sqlite/dist/wa-sqlite-async.wasm'))});
            default:return route.abort();
        }
    });
    await page.goto('https://studio.test/');
    const list = ()=>page.evaluate(async ()=> (await import('/theme-client.mjs')).listThemes());
    const save = row=>page.evaluate(async theme=> (await import('/theme-client.mjs')).saveTheme(theme),row);
    assert.deepEqual(await list(),[]);
    const one = {id:'one',name:"L'été",recipe:{palette:{primary:'#334455',count:3,secondary:null,
        adjustments:{neutral:{rotation:10}}},css:':root { --sample: #334455; }'}};
    const two = {id:'two',name:'Amber',recipe:{palette:{primary:'#d2ac61',count:1,contrast:-0.15,
        adjustments:{}},css:'sample'}};
    assert.deepEqual(await Promise.all([save(one),save(two)]),[one,two]);
    await page.reload();
    assert.deepEqual(await list(),[two,one]);
    const draft = {...one,name:'skyfezz',draft:true};
    await save(draft);
    await page.reload();
    assert.deepEqual(await list(),[two,one,draft]);
    await save({...draft,name:'skyfezz 2'});
    assert.deepEqual(await list(),[two,one,{...draft,name:'skyfezz 2'}]);
    await save(one);
    assert.deepEqual(await list(),[two,one]);
    const updated = {...two,name:'Warm',recipe:{...two.recipe,css:'other'}};
    await save(updated);
    await assert.rejects(save({...one,name:' '}),/theme name is required/);
    await assert.rejects(save({...one,id:''}),/theme ID is required/);
    await assert.rejects(save({...one,recipe:null}),/Expected a theme recipe/);
    await page.reload();
    assert.deepEqual(await list(),[one,updated]);
});
