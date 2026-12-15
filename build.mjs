import iconNames from './core/js/themes/gramlot-index/phosphor/names.json' with {type:'json'};
import {execFileSync} from 'node:child_process';
import {cpSync,readFileSync,readdirSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {openNodeSQLite} from '@asqueel/asqueel-js/adapters/node';
import {capture} from './component-designer.mjs';
import {sourceDetails} from './source-details.mjs';
import {studioIndex} from './studio-index.mjs';
import {buttonTheme} from './core/js/src/components/buttons.js';
import {previewAliases} from './theme-engine.mjs';

const root = fileURLToPath(new URL('./core/',import.meta.url));
const host = join(root,'src/gramlot');
process.env.PYTHONPATH = join(root,'src');
const standalone = process.argv.includes('--theme-only');
const out = join(fileURLToPath(new URL('.',import.meta.url)),'build',standalone?'gramlot-theme':'gramlot-studio');
const here = fileURLToPath(new URL('.',import.meta.url));
const widgets = [];
const temp = mkdtempSync(join(tmpdir(),'studio-build-'));
mkdirSync(out,{recursive:true});
try {
    const path = join(temp,'snapshot.sqlite');
    await capture(path);
    const db = openNodeSQLite(path);
    try {
        const snapshot = await studioIndex(db).snapshot();
        for (const {collection,name} of snapshot.components) widgets.push({collection,name});
        if (!standalone) {
            const details = await sourceDetails(db);
            const reference = readFileSync(join(root,'docs/public/345-widget-reference.md'),'utf8');
            const entries = new Map(reference.split('<a id="gc-345-').slice(1).map(section=>{
                const [anchor,body] = section.split('"></a>');
                return [anchor,body.trim().replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')];
            }));
            const manifest = buttonTheme();
            details[manifest.component].theme = manifest;
            const notes = JSON.parse(readFileSync(join(root,'js/src/components/catalog-notes.json'))).components;
            for (const {tag,name,doc} of await db.query('SELECT tag,name,doc FROM component')) {
                const guide = entries.get(name.toLowerCase());
                if (!guide) throw Error('Missing GC-345 reference for '+name);
                details[tag].guide = guide;
                details[tag].description = doc || notes[name] || tag;
                details[tag].fields = {};
            }
            for (const {tag,scope,name,spec} of await db.query('SELECT * FROM parameter')) {
                details[tag].fields[scope+'.'+name] = JSON.parse(spec);
            }
            const wire = execFileSync(process.env.PYTHON || 'python3',[join(here,'page.py')],{encoding:'utf8'}).trim();
            writeFileSync(join(out,'data.js'),'export const data = '+JSON.stringify({wire,snapshot,details})+';');
        }
    } finally { await db.close(); }
} finally { rmSync(temp,{recursive:true,force:true}); }
const themeDir = join(out,'theme');
mkdirSync(themeDir,{recursive:true});
const themeWire = execFileSync(process.env.PYTHON || 'python3',[join(here,'page.py'),standalone?'theme-site':'theme'],{encoding:'utf8',maxBuffer:4*1024*1024}).trim();
const aliases = previewAliases(readFileSync(join(host,'resources/themes/gramlot-base/theme.css'),'utf8'));
writeFileSync(join(themeDir,'data.js'),'export const data = '+JSON.stringify({wire:themeWire,aliases,widgets,icons:Object.keys(iconNames).sort()})+';');
const imports = {'@gramlot/gramlot':'/resources/gramlot.js','@gramlot/gramlot/components':'/resources/gramlot.js',
    '@gramlot/gramlot/markdown':'/resources/gramlot-markdown.js'};
const sheets = ['/resources/themes/gramlot-base/theme.css'];
cpSync(join(host,'resources'),join(out,'resources'),{recursive:true});
for (const item of readdirSync(join(host,'collections'),{withFileTypes:true})) {
    if (!item.isDirectory()) continue;
    const base = 'collections/'+item.name+'/assets';
    const src = join(host,base);
    if (!readdirSync(join(host,'collections',item.name)).includes('assets')) continue;
    cpSync(src,join(out,base),{recursive:true});
    for (const folder of readdirSync(src).filter(f=>['libraries','styles'].includes(f))) {
        for (const file of readdirSync(join(src,folder))) {
            const url = '/'+base+'/'+folder+'/'+file;
            if (file.endsWith('.js')) imports['@gramlot/libraries/'+file.slice(0,-3)] = url;
            if (file.endsWith('.css')) sheets.push(url);
        }
    }
}
if (!standalone) await build({entryPoints:[join(here,'studio-worker.mjs')],bundle:true,format:'esm',outfile:join(out,'studio-worker.js')});
await build({entryPoints:[join(here,'theme-worker.mjs')],bundle:true,format:'esm',outfile:join(out,'theme-worker.js')});
await build({entryPoints:[join(here,'theme.mjs')],bundle:true,format:'esm',outfile:join(themeDir,'main.mjs'),
    plugins:[{name:'catalog-bag',setup(builder) {
        builder.onResolve({filter:/^@genrojs\/bag$/},({importer})=>
            importer.endsWith('/catalog-icon-selection.js') ? {path:'@gramlot/gramlot',external:true} : undefined);
    }}],
    external:['/collections/barcodes/assets/index.js','/collections/typst/assets/index.js','@gramlot/gramlot','@gramlot/libraries/*','./data.js']});
for (const name of ['theme.css','theme-preview.css']) cpSync(join(here,name),join(themeDir,name));
cpSync(fileURLToPath(import.meta.resolve('wa-sqlite/dist/wa-sqlite-async.wasm')),join(out,'wa-sqlite-async.wasm'));
for (const name of standalone?['studio.css']:['studio.css','studio-client.mjs','theme-client.mjs','main.mjs']) cpSync(join(here,name),join(out,name));
for (const theme of standalone?[true]:[false,true]) writeFileSync(join(theme && !standalone?themeDir:out,'index.html'),`<!doctype html>
<html lang="en" data-gramlot-theme-root="/resources/themes/"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gramlot Studio · ${theme?'Theme':'Component'} Designer</title>
<script type="importmap">${JSON.stringify({imports})}</script>
${sheets.map(url=>'<link rel="stylesheet" href="'+url+'">').join('\n')}
<link rel="stylesheet" href="/studio.css">
${theme?'<link rel="stylesheet" href="/theme/theme.css"><link rel="stylesheet" href="/theme/theme-preview.css">':''}</head>
<body><main id="gramlot-root"></main><script type="module" src="${standalone?'/theme/':'./'}main.mjs"></script></body></html>`);
