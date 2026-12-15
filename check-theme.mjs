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
    const color = (name,value)=>page.locator('.td-picker[aria-label="'+name+'"] input').evaluate((input,value)=>{
        input.value=value;
        for (const type of ['input','change']) input.dispatchEvent(new Event(type,{bubbles:true}));
    },value);
    const select = name=>page.locator('select[aria-label="'+name+'"]');
    const lock = page.locator('.td-lock button');
    const nameField = page.locator('.td-form input[type=text]').first();
    await lock.waitFor();
    assert.ok(await page.locator('.td-colors-heading .td-lock button').isVisible());
    assert.equal(await page.locator('.td-seed-label button:disabled').count(),4);
    const swatchPositions = ()=>page.locator('.td-picker').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().y));
    const lockedPositions = await swatchPositions();
    assert.equal(new Set(lockedPositions).size,1);
    assert.ok(await nameField.isDisabled());
    await lock.click();
    assert.ok(await nameField.isEnabled());
    assert.deepEqual(await swatchPositions(),lockedPositions);
    const before = await read('generated.light.colors.primary');
    assert.equal(await page.locator('.td-role-swatch').count(),60);
    await color('Primary','#00663a');
    assert.equal(await read('generated.dark.colors.primary'),'#035a34');
    await color('Light background','#f1f8ff');
    await color('Dark background','#102030');
    assert.equal(await read('generated.light.colors.bg-container'),'#f1f8ff');
    assert.equal(await read('generated.dark.colors.bg-container'),'#102030');
    await page.getByRole('button',{name:'Reset Light background'}).click();
    assert.equal(await read('generated.light.colors.bg-container'),'#ffffff');
    assert.equal(await read('generated.dark.colors.bg-container'),'#102030');
    await page.getByRole('button',{name:'Reset Dark background'}).click();
    assert.equal(await read('generated.dark.colors.bg-container'),'#141414');
    await color('Secondary','#c39a3c');
    assert.equal(await read('generated.light.colors.secondary'),'#c39a3c');
    await page.getByRole('button',{name:'Reset Secondary'}).click();
    assert.equal(await read('generated.light.colors.secondary'),'#00663a');
    await lock.click();
    assert.ok(await nameField.isDisabled());
    await lock.click();
    await color('Primary','#e04523');

    assert.equal(await read('recipe.primary'),'#e04523');
    assert.equal(await read('recipe.primary'),'#e04523');
    assert.notEqual(await read('generated.light.colors.primary'),before);
    await color('Secondary','#c39a3c');
    await color('Tertiary','#00663a');
    assert.equal(await read('generated.dark.colors.secondary'),'#a98636');
    assert.equal(await read('generated.dark.colors.tertiary'),'#035a34');
    assert.equal(await page.getByText('Family settings',{exact:true}).count(),0);
    assert.ok(await page.locator('.td-matrix').evaluate(el=>el.clientWidth >= el.parentElement.clientWidth-1));
    const commands = page.getByRole('toolbar',{name:'Theme commands'});
    await page.getByRole('button',{name:'Themes',exact:true}).waitFor();
    await page.locator('.td-identity h1').getByText('Ocean',{exact:true}).waitFor();
    await commands.getByRole('status',{name:'Draft saved'}).waitFor();
    assert.equal(await page.locator('.td-tools .td-name,.td-tools .td-status').count(),0);
    assert.equal(await commands.getByRole('button',{name:/^(New|Edit theme)$/}).count(),0);
    const modes = commands.locator('.td-modes');
    const compare = modes.getByRole('switch',{name:'Compare'});
    const editor = page.locator('.td-page');
    await modes.getByRole('switch',{name:'Dark'}).check();
    await compare.uncheck();
    const matrix = page.locator('.td-table:visible');
    await matrix.getByText('Dark',{exact:true}).first().waitFor();
    await matrix.getByText('Light',{exact:true}).waitFor({state:'hidden'});
    for (const title of ['Color scales','Surfaces','All colors']) {
        await page.getByRole('tab',{name:title,exact:true}).click();
        assert.equal(await matrix.getByText('Light',{exact:true}).filter({visible:true}).count(),0);
        await matrix.getByText('Dark',{exact:true}).first().waitFor();
    }
    await page.locator('.td-table:visible').getByText('primary',{exact:true}).first().waitFor();
    await compare.check();
    await matrix.getByText('Light',{exact:true}).first().waitFor();
    assert.equal(await matrix.locator('.td-color-chip:visible').count(),2*await matrix.locator('.td-color-row:not(.td-color-header)').count());
    await click('Preview');
    const schemes = page.locator('.td-scheme:visible');
    assert.equal(await schemes.count(),2);
    for (const mode of ['light','dark']) {
        const panel = page.locator('.td-scheme[data-theme="'+mode+'"]');
        assert.equal(await panel.evaluate(el=>getComputedStyle(el).getPropertyValue('--gramlot-color-primary').trim()),
            await read('generated.'+mode+'.colors.primary'));
        assert.equal(await panel.locator('.td-icon-table img').count(),12);
    }
    await schemes.first().getByText('Save',{exact:true}).first().click();
    assert.match(await schemes.first().locator('.td-feedback').innerText(),/Saved/);
    assert.doesNotMatch(await schemes.last().locator('.td-feedback').innerText(),/Saved/);
    const drawer = page.locator('.td-widget-drawer');
    const picker = drawer.getByPlaceholder('Search widgets');
    assert.equal(await picker.isVisible(),false);
    await click('Widgets');
    for (const caption of ['Standard widgets','System tools','Pages']) {
        await drawer.getByText(caption,{exact:true}).waitFor();
    }
    for (const widget of ['menu','menuline']) {
        await picker.fill(widget);
        await drawer.locator('[data-path="standard.buttons.'+widget+'"] .row').click();
        for (const [mode,choice] of [['light','Cards'],['dark','List']]) {
            const pane = page.locator('.td-scheme[data-theme="'+mode+'"] .td-widget');
            if (widget==='menu') await pane.getByText('View',{exact:true}).click();
            await pane.getByText(choice,{exact:true}).filter({visible:true}).click();
            assert.equal(await read('widgets.'+mode+'.'+widget+'.example0.view'),choice);
            await pane.locator('p').filter({hasText:choice}).waitFor();
        }
        assert.equal(await read('widgets.light.'+widget+'.example0.view'),'Cards');
    }
    await picker.fill('tree');
    await drawer.locator('[data-path="standard.tree.tree"] .row').click();
    await click('Widgets');
    await picker.waitFor({state:'hidden'});
    assert.equal(await read('widget'),'tree');
    await page.locator('.td-widget gramlot-tree').first().waitFor();
    assert.equal(await page.locator('.td-overview:visible').count(),0);
    for (const mode of ['light','dark']) {
        const handle = page.locator('.td-scheme[data-theme="'+mode+'"] .td-titlebar');
        const detach = async()=>{
            const rect = await handle.boundingBox();
            await page.mouse.move(rect.x+65,rect.y+14);
            await page.mouse.down();
            await page.mouse.move(rect.x+65+(mode==='light'?120:-120),rect.y+74,{steps:10});
            await page.mouse.up();
            assert.equal(await read('docked.'+mode),false);
        };
        await detach();
        const dock = handle.getByText('×',{exact:true});
        await dock.click();
        await dock.waitFor({state:'hidden'});
        assert.equal(await read('docked.'+mode),true);
        await detach();
        await handle.dblclick();
        assert.equal(await read('docked.'+mode),true);
    }
    const visited = await page.evaluate(async()=>{
        const {app} = await import('/theme/main.mjs');
        const {data} = await import('/theme/data.js');
        let count = 0;
        for (const {name,collection} of data.widgets) {
            const path = name==='gramlotCatalog'?'pages.'+name:
                collection==='systools'?'system.'+name:'standard.'+collection+'.'+name;
            app.data.setItem('designer.widgetPath',path);
            if (app.data.getItem('designer.widget')!==name) throw Error('Missing widget at '+path);
            await new Promise(resolve=>requestAnimationFrame(resolve));
            const component = app.getCollection(collection).components.find(c=>c.name===name);
            const select = document.querySelector('.td-options select[aria-label="Variant"]');
            if (Boolean(select)!==Boolean(component.variants?.length)) throw Error('Wrong selector for '+name);
            if (select && select.value!=='') throw Error('Stale variant for '+name);
            for (const mode of ['light','dark']) {
                const panel = document.querySelector('.td-scheme[data-theme="'+mode+'"] .td-widget');
                const target = name==='terminal'?'gramlot-button':component.tag;
                const examples = component.examples;
                const tabs = panel.querySelector('gramlot-tab-container').shadowRoot.querySelectorAll('[role=tab]');
                if (tabs.length!==examples.length) throw Error('Incorrect example count for '+name);
                for (const [i,example] of examples.entries()) {
                    if (tabs[i].getAttribute('aria-label')!==example.title) throw Error('Incorrect tab for '+name);
                    if (i) tabs[i].click();
                    const sample = panel.querySelectorAll('.td-example')[i];
                    if (!sample.getClientRects().length || !sample.querySelector(target)) throw Error('Missing '+name+' in '+mode);
                    if (name==='htmlEditorCanvas' && sample.querySelector(target).offsetHeight<sample.offsetHeight-65)
                        throw Error('HTML editor does not fill the example');
                    if (select) {
                        for (const choice of [...component.variants.map(v=>v.name),'']) {
                            select.value = choice;
                            select.dispatchEvent(new Event('change',{bubbles:true}));
                            if (sample.querySelector(target).parameters.variant!==(choice || null))
                                throw Error('Wrong variant for '+name+' '+mode+' '+choice);
                        }
                    }
                    count++;
                }
            }
        }
        app.data.setItem('designer.widgetPath','overview');
        return count;
    });
    assert.ok(visited>=97*2*2);
    assert.equal(await page.locator('.td-overview:visible').count(),2);
    assert.equal(await page.locator('.td-widget > gramlot-tab-container').count(),0);
    await click('Touch');
    await click('Small');
    assert.equal(await schemes.first().evaluate(el=>el.offsetWidth),360);
    for (const mode of ['Dark','Light','Dark']) {
        await modes.getByRole('switch',{name:'Dark'}).setChecked(mode==='Dark');
        const grip = page.locator('.drawer').filter({hasText:'Widgets'}).first();
        const icon = await grip.evaluate(el=>({
            label:getComputedStyle(el.querySelector('.drawer-label')).color,
            tint:getComputedStyle(el.querySelector('.drawer-icon > span')).backgroundColor,
            original:getComputedStyle(el.querySelector('.drawer-icon img')).visibility
        }));
        assert.equal(icon.original,'hidden');
        assert.equal(icon.tint,icon.label);
        assert.equal(await editor.evaluate(el=>getComputedStyle(el).colorScheme),mode.toLowerCase());
        assert.equal(await editor.evaluate(el=>getComputedStyle(el).getPropertyValue('--gramlot-color-bg-container').trim()),
            await read('generated.'+mode.toLowerCase()+'.colors.bg-container'));
        assert.equal(await schemes.count(),2);
    }
    await compare.uncheck();
    assert.equal(await schemes.first().getAttribute('data-theme'),'dark');
    assert.equal(await schemes.count(),1);
    await compare.check();
    assert.equal(await schemes.count(),2);
    assert.equal(await read('mode'),'dark');
    await click('States');
    const statePanel = page.locator('.td-state-views');
    const checks = page.locator('.td-state-bar input[type=checkbox]:checked');
    assert.equal(await checks.count(),1);
    const geometry = ()=>page.locator('.td-state-settings,.td-state-view:visible,.td-state-view:visible .td-state-row:first-of-type').evaluateAll(nodes=>
        nodes.map(el=>{const {x,y,width,height}=el.getBoundingClientRect();return [x,y,width,height];}));
    const originalSize = page.viewportSize();
    for (const width of [originalSize.width,860]) {
        await page.setViewportSize({...originalSize,width});
        const initial = await geometry();
        assert.equal(initial.length,5);
        for (const label of ['Pressed','Selected','Checked','Focus','Disabled','Dragged','Hover']) {
            for (const expected of [label.toLowerCase(),'normal']) {
                await page.locator('.td-state-bar').getByText(label,{exact:true}).click();
                const state = await read('state');
                const normal = state==='normal';
                assert.equal(await checks.count(),normal ? 0 : 1);
                assert.equal(await statePanel.locator('.td-state-row:visible').count(),normal ? 2 : 4);
                assert.equal(await page.locator('.td-state-fields:visible').count(),normal ? 0 : 1);
                assert.equal(state,expected);
                assert.equal(await page.locator('.td-state-bar gramlot-button button').isDisabled(),normal);
                assert.deepEqual(await geometry(),initial,expected+' at '+width);
                assert.equal(await page.locator('.td-state-idle').isVisible(),normal);
            }
        }
        await page.locator('.td-state-bar').getByText('Hover',{exact:true}).click();
    }
    await page.setViewportSize(originalSize);
    const stateDrawer = page.locator('.td-state-drawer');
    const searchSamples = stateDrawer.getByPlaceholder('Search widgets and icons');
    for (const path of ['icons.calendar','widgets.buttons.toggleButton','widgets.inputs.checkbox']) {
        await searchSamples.fill(path.split('.').at(-1));
        await stateDrawer.locator('[data-path="'+path+'"] input[type=checkbox]').first().check();
    }
    await searchSamples.fill('');
    const savedSamples = await read('recipe.samples');
    assert.equal(savedSamples.split(',').length,7);
    assert.equal(await statePanel.locator('.td-state-icons gramlot-button').count(),16);
    assert.equal(await statePanel.locator('.td-state-actions').count(),12);
    const dimensions = ()=>statePanel.locator('.td-state-actions gramlot-button button').evaluateAll(
        elements=>elements.map(el=>[el.offsetWidth,el.offsetHeight]));
    const normalSize = await dimensions();
    assert.equal(normalSize.length,4);
    const field = page.locator('.td-state-fields:visible');
    const opacity = field.locator('input[type=range]').first();
    const samples = statePanel.locator('.td-state-samples[data-state=hover]');
    assert.equal(await samples.count(),2);
    const paint = ()=>samples.evaluateAll(rows=>rows.map(row=>{
        const widget = row.querySelector('gramlot-button').shadowRoot.querySelector('button');
        const icon = row.querySelector('.td-state-icons gramlot-button');
        return [getComputedStyle(widget).backgroundColor,getComputedStyle(icon).backgroundColor,
            widget.offsetWidth,widget.offsetHeight];
    }));
    const settled = ()=>samples.evaluateAll(rows=>Promise.all(rows.flatMap(row=>{
        getComputedStyle(row).backgroundColor;
        return row.getAnimations().map(anim=>anim.finished);
    })).then(()=>true));
    await settled();
    const original = await paint();
    await opacity.press('End');
    assert.equal(await read('states.hover.opacity'),100);
    await settled();
    const changed = await paint();
    for (const [i,row] of changed.entries()) {
        assert.notEqual(row[0],original[i][0]);
        assert.notEqual(row[1],original[i][1]);
        assert.deepEqual(row.slice(2),original[i].slice(2));
    }
    await click('Show layer');
    assert.equal(await samples.first().evaluate(el=>getComputedStyle(el).transitionDuration),'0.18s');
    await click('Show layer');
    await click('Reset state');
    assert.equal(await read('states.hover.opacity'),8);
    await opacity.press('ArrowRight');
    for (const state of ['Pressed','Checked','Disabled','Focus','Dragged','Selected']) {
        await click(state);
        assert.equal(await statePanel.locator('[data-state='+state.toLowerCase()+']').count(),2);
        assert.equal(await field.locator('strong').innerText(),state);
        assert.deepEqual(await dimensions(),normalSize);
        assert.equal(await read('recipe.samples'),savedSamples);
    }
    const fill = field.locator('input').first();
    await fill.fill('error');
    await fill.press('Enter');
    assert.equal(await read('states.selected.background'),'error');
    for (const mode of ['light','dark']) {
        const sample = statePanel.locator('[data-theme='+mode+'] [data-state=selected]');
        const actual = await sample.locator('.td-state-actions gramlot-button button').evaluate(el=>getComputedStyle(el).backgroundColor);
        const hex = await read('generated.'+mode+'.colors.error');
        assert.equal(actual,'rgb('+hex.slice(1).match(/../g).map(v=>parseInt(v,16)).join(', ')+')');
    }
    await click('Palette');
    const savedCSS = await read('generated.css');
    await click('Save');
    await page.getByRole('status',{name:'Saved locally'}).waitFor();
    const download = page.waitForEvent('download');
    await click('Export CSS');
    const file = await download;
    assert.equal(file.suggestedFilename(),'Ocean.css');
    const text = await (await file.createReadStream()).toArray();
    assert.ok(Buffer.concat(text).toString().includes('--gramlot-color-primary'));
    // Load the SQLite record independently of this tab's session draft.
    await page.evaluate(()=>sessionStorage.removeItem('studio.theme'));
    await page.reload();
    await lock.waitFor();
    assert.equal(await read('recipe.samples'),savedSamples);
    assert.equal(await read('states.hover.opacity'),9);
    assert.equal(await read('states.selected.background'),'error');
    await page.locator('.td-seeds').waitFor();
    assert.equal(await read('recipe.primary'),'#e04523');
    assert.equal(await read('recipe.secondary'),'#c39a3c');
    assert.equal(await read('recipe.tertiary'),'#00663a');
    assert.equal(await read('generated.css'),savedCSS);
    assert.ok(await nameField.isDisabled());
    await click('Duplicate');
    assert.match(await read('id'),/^draft_/);
    assert.equal(await read('name'),'Ocean copy');
    assert.equal(await page.locator('.td-identity h1').innerText(),'Ocean copy');
    assert.equal(await read('states.selected.background'),'error');
    await color('Primary','#007755');
    const appAccent = el=>getComputedStyle(el).getPropertyValue('--gramlot-color-primary').trim();
    const priorAccent = await commands.evaluate(appAccent);
    await page.getByRole('button',{name:'Themes',exact:true}).click();
    await page.getByText('Ocean copy · Draft',{exact:true}).waitFor();
    await click('Ocean');
    const chosenAccent = await read('generated.'+await read('mode')+'.colors.primary');
    assert.notEqual(chosenAccent,priorAccent);
    assert.equal(await page.locator('.td-identity h1').innerText(),'Ocean');
    const bandRoles = ['primary','primary','secondary','tertiary','primary-bg','primary-border'];
    const bandColors = await page.locator('.td-tools,.td-bands > div').evaluateAll(
        nodes=>nodes.map(el=>getComputedStyle(el).backgroundColor));
    const scheme = await read('mode');
    for (const [index,role] of bandRoles.entries()) {
        const hex = await read('generated.'+scheme+'.colors.'+role);
        assert.equal(bandColors[index],'rgb('+hex.slice(1).match(/../g).map(v=>parseInt(v,16)).join(', ')+')');
    }
    for (const selector of ['.td-page','.td-tools','.td-commands',...standalone?[]:['.studio-nav','.studio-link[aria-current]']]) {
        assert.equal(await page.locator(selector).evaluate(appAccent),chosenAccent,selector);
    }
    assert.equal(await read('name'),'Ocean');
    assert.ok(await nameField.isDisabled());
    assert.equal(await page.locator('.td-form').evaluate(appAccent),chosenAccent);
    await page.getByRole('button',{name:'Themes',exact:true}).click();
    assert.equal(await page.getByText('New theme',{exact:true}).filter({visible:true}).evaluate(appAccent),chosenAccent);
    await click('New theme');
    assert.equal(await read('locked'),false);
    assert.equal(await read('name'),'');
    assert.equal(await read('recipe.algorithm'),'ant');
    await click('Save');
    await page.getByText('Enter a theme name').waitFor();
    await page.locator('.td-form input[type=text]').first().fill('Forest');
    await page.locator('.td-identity h1').filter({hasText:'Forest'}).waitFor();
    assert.equal(await read('name'),'Forest');
    assert.equal(await read('states.hover.opacity'),8);
    assert.equal(await read('recipe.primary'),'#0090ff');
    await click('Preview');
    await click('Widgets');
    await picker.fill('button');
    await drawer.locator('[data-path="standard.buttons.button"] .row').click();
    await click('Widgets');
    const sample = schemes.first().locator('.td-widget gramlot-button:visible');
    const variants = page.getByLabel('Variant',{exact:true});
    const pairs = {
        standard:['primary-bg','primary-bg-ink'],
        primary:['primary-button','primary-button-ink'],
        secondary:['secondary-bg','secondary-bg-ink'],
        quiet:[null,'link']
    };
    for (const [variant,roles] of Object.entries(pairs)) {
        await variants.selectOption(variant);
        for (const mode of ['light','dark']) {
            const control = page.locator('.td-scheme[data-theme="'+mode+'"] .td-widget gramlot-button:visible #control');
            await control.hover({trial:true});
            await page.mouse.move(0,0);
            const measure = ()=>control.evaluate(el=>{
                const css = getComputedStyle(el);
                const {x,y,width,height} = el.getBoundingClientRect();
                return {box:[x,y,width,height],colors:[css.backgroundColor,css.color]};
            });
            const normal = await measure();
            for (const [i,role] of roles.entries()) {
                const hex = role && await read('generated.'+mode+'.colors.'+role);
                const expected = hex ? 'rgb('+hex.slice(1).match(/../g).map(v=>parseInt(v,16)).join(', ')+')' : 'rgba(0, 0, 0, 0)';
                assert.equal(normal.colors[i],expected,mode+' '+variant+' '+role);
            }
            await control.hover();
            const hover = await measure();
            assert.deepEqual(hover.box,normal.box);
            assert.notEqual(hover.colors[0],normal.colors[0]);
            await page.mouse.down();
            const pressed = await measure();
            await page.mouse.move(0,0);
            await page.mouse.up();
            assert.deepEqual(pressed.box,normal.box);
            assert.notEqual(pressed.colors[0],hover.colors[0]);
        }
    }
    await variants.selectOption('primary');
    assert.equal(await read('previewVariant'),'primary');
    for (const button of await page.locator('.td-widget gramlot-button').all()) {
        assert.equal(await button.evaluate(el=>el.parameters.variant),'primary');
    }
    await sample.getByText('Add one',{exact:true}).click();
    const primary = () => sample.evaluate(el=>getComputedStyle(el).getPropertyValue('--gramlot-color-primary').trim());
    const previous = await primary();
    await click('Palette');
    await color('Primary','#61ad33');
    await click('Preview');
    assert.equal(await read('widget'),'button');
    assert.notEqual(await primary(),previous);
    assert.equal(await primary(),await read('generated.light.colors.primary'));
    assert.equal(await read('widgets.light.button.example0.count'),1);
    assert.equal(await read('widgets.dark.button.example0.count'),0);
    if (standalone) {
        assert.equal(await page.locator('.studio-nav').count(),0);
        await page.reload();
    } else {
        const mode = await read('mode');
        const accent = await read('generated.'+mode+'.colors.primary');
        await page.locator('a[aria-label="Component Designer"]').click();
        await page.getByPlaceholder('Find a component').waitFor();
        for (const selector of ['.studio-nav','.mast','.rail']) {
            assert.equal(await page.locator(selector).evaluate(appAccent),accent,selector);
        }
        await click('Preview & examples');
        const preview = page.locator('.gramlot-catalog-preview-body gramlot-button').first();
        await preview.waitFor();
        assert.equal(await preview.evaluate(el=>getComputedStyle(el).getPropertyValue('--gramlot-color-primary').trim()),accent);
        await page.locator('a[aria-label="Theme Designer"]').click();
    }
    await page.getByText('Forest',{exact:true}).first().waitFor();
    await page.getByRole('button',{name:'Themes',exact:true}).click();
    await page.getByText('Forest · Draft',{exact:true}).waitFor();
    await page.getByText('Ocean',{exact:true}).filter({visible:true}).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await read('recipe.primary'),'#61ad33');
    await lock.click();
    const chosen = {primary:'#0055ff',secondary:'#ffff00',tertiary:'#22ac66'};
    for (const [i,key] of Object.keys(chosen).entries()) {
        await color(key[0].toUpperCase()+key.slice(1),chosen[key]);
    }
    await page.getByRole('button',{name:'Reset Tertiary'}).click();
    assert.equal(await read('generated.light.colors.tertiary'),chosen.primary);
    const manualCSS = await read('generated.css');
    await click('Save');
    await page.getByRole('status',{name:'Saved locally'}).waitFor();
    await page.getByRole('button',{name:'Themes',exact:true}).click();
    assert.equal(await page.getByText('Forest · Draft',{exact:true}).count(),0);
    await page.getByText('Ocean',{exact:true}).filter({visible:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.evaluate(()=>sessionStorage.removeItem('studio.theme'));
    await page.reload();
    await lock.click();
    assert.equal(await read('generated.css'),manualCSS);
    assert.equal(await read('recipe.secondary'),chosen.secondary);
    await page.getByRole('button',{name:'Reset Secondary'}).click();
    assert.equal(await read('generated.light.colors.secondary'),chosen.primary);
    assert.notEqual(await read('generated.css'),manualCSS);
    await lock.click();
    await click('States');
    await stateDrawer.locator('[data-path="widgets"] input[type=checkbox]').first().check({timeout:60000});
    const widgetCount = (await read('recipe.samples')).split(',').filter(path=>path.startsWith('widgets.')).length;
    assert.equal(await statePanel.locator('.td-state-actions').count(),4*widgetCount);
    for (const width of [1380,1720]) {
        await page.setViewportSize({width,height:890});
        for (const tag of ['chart-area','chart-bar','grid','tree','tab-container','tray-pane','drawing-pane']) {
            const widgets = statePanel.locator('.td-state-actions > gramlot-'+tag);
            assert.ok(await widgets.count()>=4,tag);
            assert.ok(await widgets.evaluateAll(items=>items.every(el=>
                el.offsetWidth>0 && Math.abs(el.offsetWidth-el.parentElement.clientWidth)<=1)),tag);
        }
        assert.ok(await statePanel.locator('.td-state-actions').evaluateAll(rows=>
            rows.every(row=>row.scrollWidth<=row.clientWidth+1)));
    }
    assert.deepEqual(errors,[]);
    console.log('Palette, paired preview, local save, reload and CSS export passed');
} finally { await browser.close(); }
