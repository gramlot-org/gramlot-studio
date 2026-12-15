import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import {extname} from 'node:path';

const browser = await chromium.launch();
const root = new URL('./build/gramlot-studio/',import.meta.url);
const errors = [];
try {
    const page = await browser.newPage({viewport:{width:1380,height:890}});
    page.setDefaultTimeout(7500);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',msg=>{ if (msg.type()==='error') errors.push(msg.text().slice(0,200)); });
    await page.route('**/*',route=>{
        const {origin,pathname} = new URL(route.request().url());
        if (origin!=='https://studio.test') return route.abort();
        const url = new URL(pathname==='/'?'index.html':pathname.slice(1),root);
        if (!url.href.startsWith(root.href)) return route.abort();
        const path = fileURLToPath(url);
        return route.fulfill({path,...(extname(path)==='.mjs'?{contentType:'text/javascript'}:{})});
    });
    await page.goto('https://studio.test/');
    const click = label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click();
    const search = page.getByPlaceholder('Find a component');
    await click('Documentation');
    const docs = page.locator('.detail gramlot-markdown-preview');
    await docs.waitFor();
    assert.match(await docs.evaluate(el=>el.parameters.value),/Data contract/);
    await click('Examples');
    const variant = page.locator('.example-fields select[aria-label="variant"]');
    const icon = page.locator('.example-fields input');
    const sample = page.locator('.example-sample gramlot-button');
    const picker = page.locator('.example-bar select');
    await click('Theme bindings');
    const bindings = page.locator('.theme-bindings');
    await bindings.getByText('--gramlot-button-background',{exact:true}).waitFor();
    await bindings.getByText('--gramlot-color-primary-bg',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await bindings.waitFor({state:'hidden'});
    await click('New from example');
    await page.locator('.example-form input').first().fill('Secondary save');
    await variant.selectOption('secondary');
    await icon.fill('save');
    await click('Preview changes');
    assert.equal(await sample.evaluate(el=>el.parameters.variant),'secondary');
    assert.equal(await sample.evaluate(el=>el.parameters.icon),'save');
    await click('Save example');
    await page.getByText('Saved locally',{exact:true}).waitFor();
    await icon.fill('=invalid');
    await click('Save example');
    await page.getByText('Invalid value for icon',{exact:true}).waitFor();
    await page.reload();
    await click('Examples');
    await picker.selectOption({label:'Local · Secondary save'});
    assert.equal(await variant.inputValue(),'secondary');
    assert.equal(await sample.evaluate(el=>el.parameters.icon),'save');
    await click('menu');
    assert.doesNotMatch(await picker.innerText(),/Secondary save/);
    assert.equal(await page.getByText('Theme bindings',{exact:true}).isVisible(),false);
    const menuExample = page.locator('.example-sample');
    for (const choice of ['Cards','List']) {
        await menuExample.getByText('View',{exact:true}).click();
        await menuExample.getByText(choice,{exact:true}).click();
        await menuExample.locator('p').filter({hasText:choice}).waitFor();
    }
    await menuExample.getByText('File',{exact:true}).click();
    await menuExample.getByText('Save draft',{exact:true}).click();
    await menuExample.locator('p').filter({hasText:'Draft saved'}).waitFor();
    await picker.selectOption('e1');
    await menuExample.getByLabel('Open menu').click();
    await menuExample.getByText('Author',{exact:true}).click();
    await menuExample.locator('p').filter({hasText:'Author'}).waitFor();
    await click('dropDownButton');
    await menuExample.getByLabel('Open menu').click();
    await menuExample.getByText('Duplicate',{exact:true}).click();
    await menuExample.locator('p').filter({hasText:'Copy created'}).waitFor();
    await click('button');
    assert.equal(await sample.evaluate(el=>el.parameters.variant),null);
    await click('Parameters');
    await search.fill('chartBar');
    await page.getByText('chartBar',{exact:true}).filter({visible:true}).first().waitFor();
    await search.fill('');
    await click('icon');
    assert.match(await page.locator('.impact').innerText(),/dropDownButton, menuline, toggleButton/);
    await click('variant');
    assert.doesNotMatch(await page.locator('.impact').innerText(),/menuline/);
    await click('Source & methods');
    await click('Command.blockCommand');
    assert.match(await page.locator('.source-code').innerText(),/^blockCommand\(/);
    await click('Module imports');
    await page.getByText('./bases.js',{exact:true}).filter({visible:true}).first().waitFor();
    await click('menu');
    await click('Preview & examples');
    const reference = page.locator('.gramlot-catalog-preview-body').first();
    for (const [parent,item] of [['View','Cards'],['Sort by','Date']]) {
        await reference.getByText(parent,{exact:true}).first().click();
        await reference.getByText(item,{exact:true}).first().click();
        await reference.locator('[role=status]').filter({hasText:parent+': '+item}).waitFor();
    }
    await click('CSS variables');
    await page.locator('.gramlot-catalog-css-variables').first().waitFor();
    await click('toggleButton');
    await click('Inspect');
    assert.equal(await page.locator('.detail > h2').textContent(),'toggleButton');
    await click('Parameters');
    await page.getByText('value',{exact:true}).filter({visible:true}).first().waitFor();
    const results = await page.evaluate(async ()=>{
        const {app} = await import('/main.mjs');
        const {GramlotBuilder,bundledCollections} = await import('@gramlot/gramlot');
        const {default:typst} = await import('/collections/typst/assets/index.js');
        const {default:barcodes} = await import('/collections/barcodes/assets/index.js');
        const builder = new GramlotBuilder(null,{collections:[...bundledCollections,typst,barcodes]});
        const {data} = await import('/data.js');
        const tick = ()=>new Promise(resolve=>requestAnimationFrame(resolve));
        const get = key=>app.data.getItem('studio.'+key);
        const set = (key,value)=>app.data.setItem('studio.'+key,value);
        const visited = [];
        let examples = 0;
        const previewPath = 'catalog.components.preview.';
        for (const {tag,name,collection} of data.snapshot.components) {
            set(previewPath+'detailPage','reference');
            set('catalog.components.selectedPath',collection+'.'+name);
            await tick();
            const info = data.details[tag];
            if (!get('current.guide').includes(name) || get('current.name')!==name || get('current.methods').length!==info.methods.length+1 ||
                get('current.imports').length!==info.dependencies.length ||
                get('current.params').length!==Object.keys(info.fields).length || get('code')!==info.source) {
                throw Error('Wrong inspection detail: '+tag);
            }
            set('page','catalog');
            await tick();
            const ref = document.querySelector('.gramlot-catalog-reference');
            const preview = ref?.querySelector('.gramlot-catalog-preview-body');
            const target = name==='terminal'?'gramlot-button':tag;
            if (!preview?.querySelector(target) || !preview.getClientRects().length) throw Error('Missing live preview: '+tag);
            const css = get(previewPath+'cssReferences');
            if (!css.getItem('widget') || !css.getItem('shared')) throw Error('Missing CSS scopes: '+tag);
            set(previewPath+'detailPage','examples');
            await tick();
            const panel = document.querySelector('.gramlot-catalog-examples');
            if (!panel?.getClientRects().length) throw Error('Missing examples: '+tag);
            const choices = builder.schema[name]._meta.gramlot_component.examples;
            for (const i of choices.keys()) {
                if (i) set(previewPath+'examples.'+name+'.choice',String(i));
                await tick();
                const code = [...panel.querySelectorAll('details pre')].find(el=>el.closest('details').getClientRects().length);
                if (code?.textContent!==choices[i].source || !code.parentElement.previousElementSibling?.querySelector(target)) {
                    throw Error('Missing example or source: '+tag);
                }
                examples++;
            }
            set('page','inspect');
            await tick();
            set('section','examples');
            await tick();
            for (const i of choices.keys()) {
                set('examples.selected','e'+i);
                await tick();
                const sample = document.querySelector('.example-sample');
                if (!sample.querySelector(target) || !sample.getClientRects().length)
                    throw Error('Missing authoring preview: '+tag+' '+get('examples.status'));
            }
            set('section','parameters');
            visited.push(tag);
        }
        return {visited,examples};
    });
    assert.equal(new Set(results.visited).size,100);
    assert.ok(results.examples>=2*results.visited.length);
    await page.setViewportSize({width:390,height:810});
    const rail = await page.locator('.rail').boundingBox();
    const detail = await page.locator('.detail').boundingBox();
    assert.ok(rail.y+rail.height<=detail.y+1 && detail.width>350);
    assert.deepEqual(errors,[]);
    console.log(results.visited.length+' Studio components and '+results.examples+' examples checked, including live preview, both selection directions, methods and impact.');
} finally { await browser.close(); }
