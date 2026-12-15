import {showcaseThemes} from './core/js/src/showcase-themes.js';
import {catalogue} from './core/js/src/application-style.js';
import {stateSheet} from './core/js/src/theme-states.js';
import {applicationStyle} from './theme-style.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import {extname} from 'node:path';

const browser = await chromium.launch();
const standalone = process.argv.includes('--theme-only');
const root = new URL(standalone?'./build/gramlot-theme/':'./build/gramlot-studio/',import.meta.url);
const errors = [];
try {
    const page = await browser.newPage({viewport:{width:1380,height:890}});
    page.setDefaultTimeout(7500);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',msg=>{ if (msg.type()==='error') errors.push(msg.text().slice(0,200)); });
    await page.route('**/*',route=>{
        const {origin,pathname} = new URL(route.request().url());
        if (origin!=='https://studio.test') return route.abort();
        const url = new URL(pathname.slice(1)+(pathname.endsWith('/')?'index.html':''),root);
        if (!url.href.startsWith(root.href)) return route.abort();
        const path = fileURLToPath(url);
        return route.fulfill({path,...(extname(path)==='.mjs'?{contentType:'text/javascript'}:{})});
    });
    await page.goto(standalone?'https://studio.test/':'https://studio.test/theme/');
    const click = label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click();
    const read = key=>page.evaluate(async key=>(await import('/theme/main.mjs')).app.data.getItem('designer.'+key),key);
    const matrix = page.locator('.td-table:visible');
    await matrix.locator('.td-role-table').waitFor();
    assert.equal(await read('view'),'accents');
    const cells = await matrix.locator('tbody td').evaluateAll(nodes=>nodes.map(el=>
        [el.querySelector('.td-hex').textContent,el.querySelector('small').textContent]));
    assert.equal(cells.length,60);
    for (const [i,[hex,label]] of cells.entries()) {
        const mode = i%6<3?'light':'dark';
        const family = ['primary','secondary','tertiary'][i%3];
        const step = (mode==='light'?[1,2,3,4,6,5,7,6,5,7]:
            family==='primary'?[3,4,3,4,6,7,5,6,7,5]:[1,2,3,4,6,7,5,6,7,5])[Math.floor(i/6)];
        assert.equal(label,'Step '+step);
        assert.equal(hex,await read('generated.'+mode+'.colors.'+family+'-'+step));
    }
    const chooseView = name=>page.getByRole('tab',{name,exact:true}).click();
    await chooseView('Color scales');
    assert.equal(await matrix.locator('.td-step:visible').count(),60);
    assert.equal(await matrix.locator('.td-step .td-hex').first().textContent(),await read('generated.light.colors.primary-1'));
    await chooseView('Surfaces');
    assert.equal(await matrix.locator('.td-surface-row:visible').count(),12);
    await chooseView('All colors');
    const search = matrix.locator('input');
    const inputBox = await search.boundingBox();
    const groupsBox = await matrix.locator('.td-color-groups').boundingBox();
    assert.ok(inputBox.y+inputBox.height<=groupsBox.y);
    await search.fill('bg-container');
    await matrix.getByText('bg-container',{exact:true}).waitFor();
    assert.equal(await matrix.locator('.td-color-chip:visible').count(),2);
    await search.fill('');
    await matrix.getByText('primary',{exact:true}).waitFor();
    await chooseView('Accents');
    await click('Geometry');
    const set = (key,value)=>page.evaluate(async ([k,v])=>(await import('/theme/main.mjs')).app.data.setItem('designer.'+k,v),[key,value]);

    const button = page.locator('gramlot-button:visible').filter({hasText:'Save changes'}).first().locator('button');
    const shadow = ()=>button.evaluate(el=>getComputedStyle(el,'::after').boxShadow);
    assert.equal(await shadow(),'none');
    const shape = name=>page.locator('.td-surface-choices').getByText(name,{exact:true}).click();
    const toolbarShadow = ()=>page.locator('.td-design-view:visible [role=toolbar]').first().evaluate(el=>getComputedStyle(el).boxShadow);
    await shape('Bevel');
    await set('recipe.style.bevel',75);
    const point = page.locator('gramlot-slider2d:visible').first();
    await point.click({position:{x:59,y:24}});
    assert.ok(await read('recipe.style.light.x')>0);
    const raised = await shadow();
    assert.ok(raised.includes('inset'),raised);
    await button.hover();
    await page.mouse.down();
    assert.notEqual(await shadow(),raised);
    await page.mouse.up();
    await shape('Convex');
    const convex = await shadow();
    const convexBar = await toolbarShadow();
    assert.notEqual(convex,raised);
    assert.ok(convexBar.includes('inset'));
    await shape('Concave');
    assert.notEqual(await shadow(),convex);
    assert.notEqual(await toolbarShadow(),convexBar);
    const matte = await shadow();
    await set('recipe.style.gloss',55);
    const glossy = await shadow();
    assert.notEqual(glossy,matte);
    await shape('Flat');
    assert.equal(await shadow(),'none');
    assert.equal(await toolbarShadow(),'none');
    await shape('Concave');
    assert.equal(await shadow(),glossy);
    await set('recipe.style.base','Soft');
    await set('recipe.style.defaults.density',2);
    await click('Typography');
    const title = page.locator('.td-type-heading:visible').first();
    const fontSize = ()=>title.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
    const before = await fontSize();
    const bodySize = ()=>page.locator('.td-type-body:visible').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
    const bodyBefore = await bodySize();
    await set('recipe.style.defaults.fontSize',2);
    assert.ok(await bodySize()>bodyBefore);
    await set('recipe.style.family','serif');
    await set('recipe.style.weight',1);
    await set('recipe.style.headingScale',2);
    await set('recipe.style.labelScale',-1);
    assert.ok(await fontSize()>before);
    assert.match(await title.evaluate(el=>getComputedStyle(el).fontFamily),/Georgia/);
    await set('recipe.style.min.roundness',-1);
    await set('recipe.style.branded',true);
    await click('Icons');
    const library = page.locator('.td-icon-library');
    const iconSearch = page.locator('input:visible:not([type=checkbox]):not([type=range])').last();
    await iconSearch.fill('airplane');
    await iconSearch.press('Enter');
    const samples = library.locator('[part~=icon-sample]');
    await samples.first().waitFor();
    assert.equal(await samples.count(),4);
    for (const state of ['Hover','Selected','Checked','Normal']) {
        await page.locator('.td-icon-icon .td-icon-state').getByText(state,{exact:true}).hover();
        assert.equal(await read('iconState'),state.toLowerCase());
    }
    await library.getByLabel('Custom: airplane',{exact:true}).first().click();
    await set('recipe.iconPreset.box.radius',11);
    await set('recipe.iconPreset.iconHover.opacity',65);
    assert.equal(await samples.first().evaluate(el=>getComputedStyle(el).borderRadius),'11px');
    await set('compare',false);
    await page.waitForTimeout(300);
    assert.equal(await library.locator('[part~=icon-sample]:visible').count(),4);
    await set('compare',true);
    const chooseColor = async (group,index,role) => {
        const field = page.locator(group+' .td-role-current').nth(index);
        await field.click();
        const chip = page.locator('.td-role-option:visible').getByText(role[0].toUpperCase()+role.slice(1)+(role==='secondary'?' soft':''),{exact:true});
        await chip.waitFor();
        if (role==='secondary') {
            const background = ()=>samples.first().evaluate(el=>getComputedStyle(el).backgroundColor);
            const before = await background();
            const saved = await read('recipe.iconPreset.boxHover.background');
            await page.locator('.td-role-option:visible').getByText('Error soft',{exact:true}).hover();
            const trial = await background();
            assert.notEqual(trial,before);
            assert.equal(await read('recipe.iconPreset.boxHover.background'),saved);
            await field.hover();
            assert.equal(await background(),before);
        }
        await chip.click();
        assert.ok(await field.isVisible());
    };
    await chooseColor('.td-icon-icon',2,'error');
    assert.equal(await read('recipe.iconPreset.iconSelected.color'),'error');
    await click('Icon Box');
    await chooseColor('.td-icon-box',2,'secondary');
    await chooseColor('.td-icon-box',3,'primary');
    assert.equal(await read('recipe.iconPreset.boxHover.background'),'secondary-bg');
    assert.equal(await read('recipe.iconPreset.boxHover.outline'),'primary');
    assert.equal(await read('recipe.iconPreset.iconSelected.color'),'error');
    await click('Commands');
    await set('replacement','@omit');
    await click('Apply icon');
    await set('command','undo');
    await set('replacement','bookmark');
    await click('Apply icon');
    await click('Preview');
    await set('widgetPath','standard.buttons.button');
    await click('Customize');
    await set('variable','--gramlot-button-height');
    await set('customValue','47px');
    await click('All variants');
    await click('primary');
    await click('secondary');
    await click('Apply value');
    assert.equal(await read('widgetError'),'');
    assert.equal(await read('customVariants'),'primary,secondary');
    const select = page.getByLabel('Variant',{exact:true});
    for (const variant of ['primary','secondary','quiet','']) {
        await select.selectOption(variant);
        const button = page.locator('.td-widget gramlot-button:visible').first();
        const height = await button.evaluate(el=>getComputedStyle(el).getPropertyValue('--gramlot-button-height').trim());
        assert.equal(await button.getAttribute('data-variant'),variant || null);
        assert.equal(height,['primary','secondary'].includes(variant)?'47px':'25px');
    }
    await click('button · primary');
    await click('Remove');
    assert.equal(await read('recipe.widgets.button.primary'),null);
    assert.equal(await read('recipe.widgets.button.secondary.--gramlot-button-height'),'47px');
    await set('recipe.light','#f1f8ff');
    await set('recipe.dark','#102030');
    await page.getByRole('status',{name:'Draft saved'}).waitFor();
    assert.equal(await read('statusIcon'),'edit');
    await click('Save');
    await page.getByRole('status',{name:'Saved locally'}).waitFor();
    await page.evaluate(()=>sessionStorage.removeItem('studio.theme'));
    await page.reload();
    await click('Geometry');
    const style = await page.evaluate(async ()=>(await import('/theme/main.mjs')).app.data.getItem('designer.recipe.style').asDict(false,false,true));
    assert.equal(await read('generated.light.colors.bg-container'),'#f1f8ff');
    assert.equal(await read('generated.dark.colors.bg-container'),'#102030');
    assert.equal(await read('recipe.iconSet'),'airplane');
    assert.equal(await read('recipe.iconPreset.boxHover.background'),'secondary-bg');
    assert.equal(await read('recipe.iconPreset.boxHover.outline'),'primary');
    assert.equal(await read('recipe.iconPreset.iconSelected.color'),'error');
    assert.equal(await read('recipe.iconPreset.box.radius'),11);
    assert.equal(await read('recipe.iconPreset.iconHover.opacity'),65);
    assert.deepEqual(style.icons,{save:null,undo:'bookmark'});
    assert.equal(style.min.roundness,-1);
    assert.equal(style.branded,true);
    assert.equal(style.base,'Soft');
    assert.equal(style.bevel,75);
    assert.equal(style.surface,'concave');
    assert.equal(style.gloss,55);
    assert.equal(style.family,'serif');
    assert.equal(style.headingScale,2);
    assert.equal(style.labelScale,-1);
    assert.equal(style.weight,1);
    assert.ok(style.light.x>0);
    for (const mode of ['dark','light']) {
        await page.locator('.td-modes').getByRole('switch',{name:'Dark'}).setChecked(mode==='dark');
        const colors = await page.evaluate(async mode=>(await import('/theme/main.mjs')).app.data
            .getItem('designer.generated.'+mode+'.colors').asDict(false,false,true),mode);
        const rendered = await page.locator('.td-commands').evaluate(el=>{
            const style = getComputedStyle(el);
            return ['surface-subtle','surface','surface-contrasted','ink','text-secondary','border']
                .map(key=>style.getPropertyValue('--gramlot-'+key).trim());
        });
        assert.deepEqual(rendered,[colors['bg-layout'],colors['bg-base'],colors.fill,colors.text,
            colors['text-secondary'],colors['border-secondary']]);
        assert.equal(new Set([colors.text,colors['text-secondary'],colors['text-tertiary']]).size,3);
    }
    const download = page.waitForEvent('download');
    await click('Export CSS');
    const file = await download;
    const css = Buffer.concat(await (await file.createReadStream()).toArray()).toString();
    assert.ok(css.includes('--gramlot-color-bg-container: #f1f8ff;'));
    assert.ok(css.includes('--gramlot-color-bg-container: #102030;'));
    assert.ok(css.includes('--gramlot-toolbar-bevel:inset'));
    assert.ok(css.includes('--gramlot-button-pressed-bevel:inset'));
    assert.match(css,/--gramlot-font-scale:1.125/);
    assert.match(css,/bookmark.svg/);
    assert.ok(css.includes('--gramlot-font-ui:Georgia,serif'));
    assert.ok(css.includes('--gramlot-site-icon-radius:11px'));
    assert.ok(css.includes('--gramlot-site-icon-hover-opacity:0.65'));
    assert.ok(css.includes('gramlot-button[data-variant="secondary"] { --gramlot-button-height: 47px; }'));
    assert.ok(!css.includes('gramlot-button[data-variant="primary"]'));
    const saved = await page.evaluate(async ()=>{
        const worker = new Worker('/theme-worker.js',{type:'module'});
        try {
            return await new Promise((resolve,reject)=>{
                worker.onmessage = ({data})=>data.error ? reject(Error(data.error)) : resolve(data.result);
                worker.postMessage({operation:'list'});
            });
        } finally { worker.terminate(); }
    });
    const {name,recipe} = saved.find(item=>!item.draft);
    assert.deepEqual(recipe.widgets,{button:{secondary:{'--gramlot-button-height':'47px'}}});
    const definition = applicationStyle({...recipe.style,icons:recipe.icons},recipe.css);
    assert.equal(Object.hasOwn(definition.defaults,'palette'),false);
    const appResult = await page.evaluate(async ({name,definition})=>{
        const {app} = await import('/theme/main.mjs');
        const {Bag} = await import('@gramlot/gramlot');
        app.data.setItem('test.styleThemes',new Bag({[name]:definition}));
        const release = app.dom.mountIndexTheme('test');
        try {
            app.data.setItem('test.style.name',name);
            app.data.setItem('test.style.density',1);
            app.data.setItem('test.style.reset',true);
            return [app.data.getItem('test.style.density'),app.data.getItem('test.style.locked.palette'),
                document.head.lastElementChild.textContent.includes('bookmark.svg')];
        } finally { release(); }
    },{name,definition});
    assert.deepEqual(appResult,[2,true,true]);
    await page.reload();
    await page.getByRole("button",{name:"Themes",exact:true}).waitFor();
    const catalogueThemes = catalogue({});
    assert.equal(Object.keys(showcaseThemes).length,5);
    for (const [title,example] of Object.entries(showcaseThemes)) {
        await page.getByRole('button',{name:'Themes',exact:true}).click();
        await click(title);
        await page.locator('.td-identity h1').filter({hasText:title}).waitFor();
        assert.equal(await read('name'),title);
        assert.equal(await page.locator('.td-identity').innerText(),title);
        for (const mode of ['dark','light']) {
            await page.locator('.td-modes').getByRole('switch',{name:'Dark'}).setChecked(mode==='dark');
            assert.equal(await read('mode'),mode);
            const roles = ['primary','secondary','tertiary','primary-bg','primary-border'];
            assert.deepEqual(await page.locator('.td-bands span').allTextContents(),
                await Promise.all(roles.map(role=>read('generated.'+mode+'.colors.'+role))));
        }
        assert.equal(await read('recipe.style.base'),example.base);
        for (const [key,value] of Object.entries(example.defaults)) {
            assert.equal(await read('recipe.style.defaults.'+key),value,title+' '+key);
        }
        const css = await read('generated.css');
        assert.equal(css+stateSheet(example.states),catalogueThemes.get(title).css);
        const [command,icon] = Object.entries(example.icons)[0];
        assert.equal(await read('recipe.style.icons.'+command),icon);
    }
    for (const [title,example] of Object.entries(showcaseThemes)) {
        const {css} = catalogueThemes.get(title);
        const [icon] = Object.values(example.icons);
        const result = await page.evaluate(async ({title,icon,css})=>{
            const {app} = await import('/theme/main.mjs');
            const release = app.dom.mountIndexTheme(title);
            try {
                app.data.setItem(title+'.style.name',title);
                app.data.setItem(title+'.style.density',1);
                app.data.setItem(title+'.style.reset',true);
                const sheet = [...document.querySelectorAll('style')].find(el=>el.textContent.includes(css));
                return [app.data.getItem(title+'.style.density'),app.data.getItem(title+'.style.motion'),
                    app.data.getItem(title+'.style.locked.palette'),sheet?.textContent.includes('/'+icon+'.svg')];
            } finally { release(); }
        },{title,icon,css});
        assert.deepEqual(result,[example.defaults.density,example.defaults.motion,true,true],title);
    }
    console.log('All five Studio recipes match application Light/Dark CSS, icons and reset');
    assert.deepEqual(errors,[]);
    console.log('Branded Style, icon mapping, CSS export, SQLite reopen and application reset passed');
} finally { await browser.close(); }
