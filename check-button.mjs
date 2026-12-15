/** Compare the real Designer example with a separate application using its exported CSS.
 * Pass the extracted Designer directory and installed Python gramlot directory together. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright';

const args = process.argv.slice(2);
assert.ok(args.length===0 || args.length===2,'Expected both Designer and application directories');
const packaged = args.length===2;
const designer = resolve(args[0] ?? fileURLToPath(new URL('./build/gramlot-studio/',import.meta.url)));
const runtime = resolve(args[1] ?? fileURLToPath(new URL('./core/src/gramlot/',import.meta.url)));
for (const name of ['resources/gramlot.js','resources/themes/gramlot-base/theme.css']) {
    assert.ok(readFileSync(resolve(runtime,name)).equals(readFileSync(resolve(designer,name))),name+' differs');
}
const prefix = packaged ? '/designers/' : '/';
const browser = await (process.env.BROWSER==='webkit'?webkit:chromium).launch();
try {
    const context = await browser.newContext({viewport:{width:1440,height:940}});
    const errors = [];
    context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
    const studio = await context.newPage();
    const app = await context.newPage();
    context.setDefaultTimeout(7500);
    const origin = 'https://studio.test';
    const entry = origin+prefix+'theme/';
    const buttons = ['standard','primary','secondary','quiet'];
    let css;
    await context.route('**/*',route=>{
        const url = new URL(route.request().url());
        if (url.origin!==origin) return route.abort();
        if (url.pathname==='/sample') {
            assert.ok(['light','dark'].includes(url.searchParams.get('mode')));
            return route.fulfill({contentType:'text/html',body:`<!doctype html>
<html data-theme="${url.searchParams.get('mode')}" data-gramlot-theme-root="/app/resources/themes/">
<link rel="stylesheet" href="/app/resources/themes/gramlot-base/theme.css">
<style>${css}</style><main id="gramlot-root"></main>
<script type="module">
import {Gramlot,GramlotBuilder} from '/app/resources/gramlot.js';
const app = new Gramlot({document,transport:false});
const builder = new GramlotBuilder();
for (const variant of ${JSON.stringify(buttons)}) {
    const row = builder.root.div({padding:'8px'});
    row.button('Add one',{variant,id:variant});
}
app.src.startSource(builder.toTytx());
</script></html>`});
        }
        const application = url.pathname.startsWith('/app/');
        const root = application ? runtime : designer;
        const base = application ? '/app/' : prefix;
        if (!url.pathname.startsWith(base)) return route.abort();
        const path = resolve(root,url.pathname.slice(base.length)+(url.pathname.endsWith('/')?'index.html':''));
        if (!path.startsWith(root+sep)) return route.abort();
        return route.fulfill({path,...(extname(path)==='.mjs'?{contentType:'text/javascript'}:{})});
    });
    await studio.goto(entry);
    await studio.getByText('Preview',{exact:true}).first().click();
    css = await studio.evaluate(async()=>{
        const {app} = await import('./main.mjs');
        app.data.setItem('designer.widgetPath','standard.buttons.button');
        return app.data.getItem('designer.generated.css');
    });
    assert.ok(css.includes('--gramlot-color-primary:'));
    const snapshot = button=>button.evaluate(el=>{
        const s=getComputedStyle(el);
        return [s.backgroundColor,s.color,s.columnGap,s.padding,s.minBlockSize,s.borderRadius];
    });
    async function states(page,button) {
        await page.bringToFront();
        await button.hover({trial:true});
        await page.mouse.move(0,0);
        const normal = await snapshot(button);
        await button.hover();
        const hover = await snapshot(button);
        await page.mouse.down();
        const pressed = await snapshot(button);
        await page.mouse.move(0,0);
        await page.mouse.up();
        return {normal,hover,pressed};
    }
    for (const mode of ['light','dark']) {
        await app.goto(origin+'/sample?mode='+mode);
        for (const variant of buttons) {
            await studio.getByLabel('Variant',{exact:true}).selectOption(variant);
            const preview = studio.locator('.td-scheme[data-theme="'+mode+'"] .td-widget gramlot-button #control');
            const control = app.locator('gramlot-button#'+variant+' #control');
            assert.deepEqual(await states(app,control),await states(studio,preview),mode+' '+variant);
        }
    }
    assert.deepEqual(errors,[]);
    console.log('Button parity passed: two schemes, four variants, three states');
} finally { await browser.close(); }
