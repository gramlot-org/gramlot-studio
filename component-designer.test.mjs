import test from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {openNodeSQLite} from '@asqueel/asqueel-js/adapters/node';
import {capture, restore} from './component-designer.mjs';

const root = fileURLToPath(new URL('./core/js/',import.meta.url));
function fixture(t) {
    const dir = mkdtempSync(join(tmpdir(),'gramlot-studio-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    return {dir,db:join(dir,'studio.sqlite'),target:join(dir,'src','components')};
}

test('reconstruct the entire component tree and compare the Builder exports',async t=>{
    const {dir,db,target} = fixture(t);
    await capture(db);
    const original = join(root,'src','components');
    // Reuse the rest of the framework, but exclude the original component tree.
    cpSync(join(root,'src'),join(dir,'src'),{recursive:true,filter:path=>path!==original});
    for (const folder of ['themes','node_modules']) symlinkSync(join(root,folder),join(dir,folder),'dir');
    cpSync(join(root,'package.json'),join(dir,'package.json'));
    await restore(db,target);
    const files = path=>readdirSync(path,{recursive:true,withFileTypes:true})
        .filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name).slice(path.length)).sort();
    assert.deepEqual(files(target),files(original));
    for (const file of files(original)) {
        assert.deepEqual(readFileSync(join(target,file)),readFileSync(join(original,file)),file);
    }
    const restored = name=>import(pathToFileURL(join(dir,'src',name)));
    const {bundledCollections} = await restored('bundled-collections.js');
    const {default:buttons} = await restored('components/buttons.js');
    const {default:typst} = await restored('components/typst.js');
    const {default:barcodes} = await restored('components/barcodes.js');
    const collections = [buttons,...bundledCollections,typst,barcodes];
    const index = openNodeSQLite(db);
    try {
        const tags = (await index.query('SELECT tag FROM component ORDER BY tag')).map(row=>row.tag);
        assert.deepEqual(tags,collections.flatMap(c=>c.components.map(item=>item.tag)).sort());
        for (const c of collections) {
            const shipped = readFileSync(join(root,'../src/gramlot/collections',c.name+'.json'),'utf8');
            assert.equal(JSON.stringify(c.toDocument(),null,2)+'\n',shipped,c.name);
        }
        const rows = 'SELECT name FROM parameter WHERE tag=? ORDER BY name';
        assert.deepEqual((await index.query(rows,['gramlot-button'])).map(row=>row.name),['action','disabled','icon','variant']);
        const descriptor = 'SELECT d.base FROM definition d JOIN component c ON c.descriptor_id=d.node_id WHERE c.tag=?';
        assert.equal((await index.query(descriptor,['gramlot-button']))[0].base,'Command');
        assert.deepEqual((await index.query('SELECT tag FROM component WHERE descriptor_id IS NULL')),[]);
        assert.deepEqual((await index.query('SELECT tag,name FROM parameter_origin WHERE node_id IS NULL')),[]);
        assert.equal((await index.query('SELECT count(*) n FROM parameter_origin'))[0].n,
            (await index.query('SELECT count(*) n FROM parameter'))[0].n);
        assert.equal((await index.query("SELECT count(*) n FROM component_source WHERE role='base' AND node_id IS NOT NULL"))[0].n,tags.length);
        const charts = (await index.query(`SELECT c.name,o.type_id,f.name factory,m.path FROM chart_origin o
            JOIN component c USING(tag) JOIN ast_node f ON f.id=o.factory_id
            JOIN ast_node r ON r.id=o.record_id JOIN module m ON m.id=r.module_id`));
        assert.equal(charts.length,27);
        for (const c of charts) {
            assert.equal(c.factory,'chartTypeElement');
            assert.equal(c.path,'chart-types/'+c.type_id+'.js');
            assert.equal(c.name.toLowerCase(),'chart'+c.type_id.toLowerCase());
        }
        const trace = 'SELECT kind,owner FROM parameter_origin WHERE tag=? AND name=? AND scope=?';
        for (const [component,key,kind,owner] of [
            ['button','action','base','Command'],['button','icon','base','Command'],
            ['button','disabled','base','Command'],['button','variant','generated','variants'],
            ['toggle-button','value','direct','toggleButton'],['chart-bar','measures','generated','bar'],
            ['chart-bar','engine','inherited','ChartView'],['textbox','validate_min_if','generated','FieldState'],
            ['textbox','validate_min','mixin','FieldState'],['tray-pane','storepath','shared','trayDefinition']
        ]) assert.deepEqual({...(await index.query(trace,['gramlot-'+component,key,'parameters']))[0]},{kind,owner});
        assert.equal((await index.query(trace,['gramlot-frame-pane','width','childParameters']))[0].owner,'BorderContainer');
        const affected = `SELECT c.name FROM parameter_impact i JOIN component c ON c.tag=i.affected_tag
            WHERE i.tag='gramlot-button' AND i.name=? ORDER BY c.name`;
        assert.deepEqual((await index.query(affected,['icon'])).map(r=>r.name),['button','dropDownButton','menuline','toggleButton']);
        assert.deepEqual((await index.query(affected,['variant'])).map(r=>r.name),['button','dropDownButton','toggleButton']);
        assert.deepEqual((await index.query("SELECT * FROM import_target WHERE status='missing'")),[]);
        assert.equal((await index.query('PRAGMA foreign_key_check')).length,0);
    } finally { await index.close(); }
});

test('capture does not run dynamic declarations or guess an ambiguous source',async t=>{
    const {dir,db} = fixture(t);
    const input = join(dir,'input');
    mkdirSync(input);
    const code = `throw Error('capture must not execute a module');
        const sample = defineComponent({name:'sample',tag:'gramlot-sample',parameters:makeFields()});
        defineCollection({name:'demo',components:[sample]});
        const load = path => import(path);`;
    writeFileSync(join(input,'sample.js'),code);
    const _meta = {render_tag:'gramlot-sample',gramlot_component:{parameters:{test:{dtype:'T'}}}};
    writeFileSync(join(dir,'demo.json'),JSON.stringify({
        grammar:{name:'demo'},elements:{sample:{doc:null,_meta}}
    }));
    await capture(db,input,dir);
    const index = openNodeSQLite(db);
    try {
        assert.equal((await index.query('SELECT kind FROM parameter_origin'))[0].kind,'unresolved');
        assert.equal((await index.query('SELECT status FROM import_target'))[0].status,'dynamic');
        assert.equal((await index.query('SELECT count(*) n FROM parameter_impact'))[0].n,0);
    } finally { await index.close(); }
    writeFileSync(join(input,'second.js'),"defineComponent({name:'sample',tag:'gramlot-sample'});");
    await assert.rejects(()=>capture(join(dir,'duplicate.sqlite'),input,dir),/Ambiguous descriptor/);
});

test('restore only depends on the snapshot, including shorthand, private fields and trivia',async t=>{
    const {dir,db,target} = fixture(t);
    const input = join(dir,'input');
    mkdirSync(input);
    mkdirSync(join(dir,'src'));
    const code = "\uFEFF// caffè ☕\r\nimport {a} from './other.js';\r\n"+
        "class X { #x=1n; get x(){return this.#x} }\r\n"+
        "export const data = {a, label:`Σ ${a}`, re:/ab+/gi};  \r\n";
    writeFileSync(join(input,'sample.js'),code);
    await capture(db,input);
    writeFileSync(join(input,'sample.js'),'throw Error("wrong source");');
    await restore(db,target);
    assert.equal(readFileSync(join(target,'sample.js'),'utf8'),code);
    await assert.rejects(()=>restore(db,target),{code:'EEXIST'});
    await assert.rejects(()=>capture(db,input),{code:'EEXIST'});
    const index = openNodeSQLite(db);
    try {
        assert.equal((await index.query('SELECT status FROM import_target'))[0].status,'missing');
        await index.execute("UPDATE ast_node SET tail='edited' WHERE kind='Program'");
        await assert.rejects(()=>restore(db,join(dir,'changed')),/Content mismatch/);
        await index.execute("UPDATE module SET path='../escape.js'");
        await assert.rejects(()=>restore(db,join(dir,'unsafe')),/Invalid module path/);
    } finally { await index.close(); }
});
