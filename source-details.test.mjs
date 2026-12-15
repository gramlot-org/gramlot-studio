import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openNodeSQLite} from '@asqueel/asqueel-js/adapters/node';
import {capture} from './component-designer.mjs';
import {sourceDetails} from './source-details.mjs';

test('component snippets, method owners and imports come from the captured modules',async t=>{
    const dir = mkdtempSync(join(tmpdir(),'studio-source-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const path = join(dir,'studio.sqlite');
    await capture(path);
    const db = openNodeSQLite(path);
    try {
        const details = await sourceDetails(db);
        const tags = await db.query('SELECT tag FROM component ORDER BY tag');
        assert.deepEqual(Object.keys(details),tags.map(r=>r.tag));
        const modules = new Map();
        for (const component of Object.values(details)) {
            assert.ok(component.source.includes('defineComponent('),component.path);
            assert.ok(component.methods.length,component.path);
            assert.equal(new Set(component.methods.map(m=>m.name)).size,component.methods.length,component.path);
            for (const method of component.methods) {
                const [file,line] = method.path.split(':');
                if (!modules.has(file)) {
                    const code = readFileSync(new URL('./core/js/src/components/'+file,import.meta.url),'utf8');
                    modules.set(file,{code,lines:code.split('\n')});
                }
                const {code,lines} = modules.get(file);
                assert.ok(lines[Number(line)-1].includes(method.source.split('\n')[0]),method.path);
                assert.ok(code.includes(method.source),method.name);
            }
        }
        const button = details['gramlot-button'];
        assert.match(button.path,/^buttons\.js:\d+$/);
        assert.doesNotMatch(button.source,/gramlot-toggle-button/);
        assert.ok(button.dependencies.some(d=>d.name==='./bases.js' && d.path==='bases.js' && d.status==='local'));
        assert.ok(button.dependencies.some(d=>d.name==='../icons.js' && d.status==='external'));
        assert.ok(button.methods.some(m=>m.name==='Command.blockCommand'));
        assert.ok(button.methods.every(m=>!m.name.startsWith('menuLine.')));
        assert.ok(details['gramlot-menu-line'].methods.some(m=>m.name==='menuLine.constructor'));
        const textbox = details['gramlot-textbox'];
        for (const owner of ['Labelbox','FieldState','NativeControl','textEditor']) {
            assert.ok(textbox.methods.some(m=>m.name.startsWith(owner+'.')),owner);
        }
        const bar = details['gramlot-chart-bar'];
        assert.match(bar.path,/^chart-types\/bar\.js:\d+$/);
        assert.match(bar.source,/id:'bar'/);
        assert.match(bar.source,/function chartTypeElement\(type\)/);
        assert.ok(bar.methods.some(m=>m.name==='ChartView.projectAttributes'));
        assert.ok(bar.methods.some(m=>m.name==='chartBar.projectAttributes'));
        assert.notEqual(bar.source,details['gramlot-chart-area'].source);

        await db.execute("UPDATE ast_node SET tail='edited' WHERE kind='Program'");
        await assert.rejects(sourceDetails(db),/Content mismatch/);
    } finally { await db.close(); }
});
