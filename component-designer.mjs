/** Offline Component Designer experiment. Never loaded by Gramlot pages or servers. */
import {parse} from 'acorn';
import {provenance} from './component-provenance.mjs';
import {createHash} from 'node:crypto';
import {closeSync, mkdirSync, openSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, resolve, sep} from 'node:path';
import {openNodeSQLite} from '@asqueel/asqueel-js/adapters/node';
import {insertRows} from './rows.mjs';
import {fileURLToPath, pathToFileURL} from 'node:url';

const src = fileURLToPath(new URL('./core/js/src/components/',import.meta.url));
const digest = data => createHash('sha256').update(data).digest('hex');
const options = {ecmaVersion:'latest',sourceType:'module'};

const schema = `
CREATE TABLE module (
  id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, sha256 TEXT NOT NULL, asset BLOB
);
CREATE TABLE ast_node (
  id INTEGER PRIMARY KEY, module_id INTEGER NOT NULL REFERENCES module,
  parent_id INTEGER REFERENCES ast_node, field TEXT, position INTEGER,
  kind TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL,
  name TEXT, prefix TEXT, tail TEXT NOT NULL
);
CREATE INDEX ast_children ON ast_node(parent_id);
CREATE INDEX ast_module ON ast_node(module_id);
CREATE TABLE dependency (
  node_id INTEGER PRIMARY KEY REFERENCES ast_node, specifier TEXT
);
CREATE TABLE definition (
  node_id INTEGER PRIMARY KEY REFERENCES ast_node, name TEXT, tag TEXT, base TEXT
);
CREATE TABLE collection (
  name TEXT PRIMARY KEY, module_id INTEGER NOT NULL REFERENCES module
);
CREATE TABLE component (
  tag TEXT PRIMARY KEY, collection TEXT NOT NULL REFERENCES collection,
  name TEXT NOT NULL, descriptor_id INTEGER REFERENCES definition, doc TEXT,
  UNIQUE(collection, name)
);
CREATE TABLE parameter (
  tag TEXT REFERENCES component, scope TEXT, name TEXT, spec TEXT NOT NULL,
  PRIMARY KEY(tag, scope, name)
);
CREATE TABLE example (
  tag TEXT REFERENCES component, position INTEGER, title TEXT NOT NULL, source TEXT NOT NULL,
  PRIMARY KEY(tag, position)
);
CREATE TABLE variant (
  tag TEXT REFERENCES component, position INTEGER, name TEXT NOT NULL, spec TEXT NOT NULL,
  PRIMARY KEY(tag, position)
);
CREATE VIEW method AS SELECT m.path, n.id, n.name, n.start, n.end FROM ast_node n
  JOIN module m ON m.id=n.module_id WHERE n.kind='MethodDefinition';
`;

function indexModule(db,trace) {
    let next = 0;
    return async (moduleId,path,source) => {
        const insert = [], dependency = [], definition = [], register = [];
        const tree = parse(source,options);
        const ids = new WeakMap();
        const collectionClasses = new Set(tree.body
            .filter(n=>n.type==='ClassDeclaration' && n.superClass?.name==='ComponentCollection')
            .map(n=>n.id.name));
        function visit(node,parent,field,position,prefix) {
            const id = ++next;
            ids.set(node,id);
            const children = [];
            for (const [key,value] of Object.entries(node)) {
                if (Array.isArray(value)) {
                    value.forEach((v,i) => { if (v?.type) children.push([v,key,i]); });
                } else if (value?.type) children.push([value,key,null]);
            }
            children.sort(([a],[b]) => a.start-b.start || b.end-a.end);
            // Keep each byte once. Shorthand keys and import names may share
            // a range. Both AST nodes are indexed; only the first emits text.
            let cursor = node.start;
            const parts = children.map(([child,key,i]) => {
                if (child.start < cursor && child.end > cursor) throw Error('Overlapping syntax ranges');
                const before = prefix === null || child.start < cursor ? null : source.slice(cursor,child.start);
                cursor = Math.max(cursor,child.end);
                return [child,key,i,before];
            });
            const name = node.name ?? node.key?.name ?? node.id?.name ?? null;
            insert.push([id,moduleId,parent,field,position,node.type,node.start,node.end,name,prefix,
                prefix === null ? '' : source.slice(cursor,node.end)]);
            if (node.type==='ImportExpression' || node.type==='ImportDeclaration' ||
                (node.type.startsWith('Export') && node.source)) {
                dependency.push([id,node.source.type==='Literal' ? node.source.value : null]);
            }
            const factory = node.type==='CallExpression' && node.callee.name;
            if (factory==='defineComponent' || factory==='defineCollection' ||
                (node.type==='NewExpression' && collectionClasses.has(node.callee.name))) {
                const props = node.arguments[0]?.properties ?? [];
                const prop = key => props.find(p=>!p.computed && p.key?.name===key)?.value;
                if (factory!=='defineComponent') {
                    register.push([prop('name').value,moduleId]);
                } else {
                    definition.push([id,prop('name')?.value ?? null,prop('tag')?.value ?? null,
                        prop('base')?.name ?? prop('extends')?.name ?? null]);
                }
            }
            for (const [child,key,i,before] of parts) visit(child,id,key,i,before);
        }
        visit(tree,null,null,null,'');
        trace.module(path,tree,ids);
        await insertRows(db,'ast_node',insert);
        await insertRows(db,'dependency',dependency);
        await insertRows(db,'definition',definition);
        await insertRows(db,'collection',register);
    };
}

// Index effective metadata from the existing Builder export. These tables
// are projections for queries, never an alternative grammar generator.
async function indexGrammar(db,dir) {
    for (const {name} of await db.query('SELECT name FROM collection')) {
        const component = [], parameter = [], example = [], variant = [];
        const document = JSON.parse(readFileSync(join(dir,name+'.json'),'utf8'));
        if (document.grammar.name !== name) throw Error('Unexpected grammar for '+name);
        for (const [key,element] of Object.entries(document.elements)) {
            // Structural grammar elements (e.g. grid columns) are not components.
            if (!element._meta?.gramlot_component) continue;
            const {render_tag:tag,gramlot_component:meta} = element._meta;
            component.push([tag,name,key,null,element.doc]);
            for (const scope of ['parameters','childParameters','descendantParameters']) {
                for (const [field,spec] of Object.entries(meta[scope] ?? {})) {
                    parameter.push([tag,scope,field,JSON.stringify(spec)]);
                }
            }
            meta.examples?.forEach((e,i)=>example.push([tag,i,e.title,e.source]));
            meta.variants?.forEach((v,i)=>variant.push([tag,i,v.name,JSON.stringify(v)]));
        }
        await insertRows(db,'component',component);
        await insertRows(db,'parameter',parameter);
        await insertRows(db,'example',example);
        await insertRows(db,'variant',variant);
    }
}

export async function capture(database, directory=src, grammars=fileURLToPath(new URL('./core/src/gramlot/collections/',import.meta.url))) {
    closeSync(openSync(database,'wx'));
    const db = openNodeSQLite(database);
    try {
        await db.execute('BEGIN;'+schema);
        let moduleId = 0;
        const trace = provenance(db);
        const index = indexModule(db,trace);
        for (const entry of readdirSync(directory,{recursive:true,withFileTypes:true})) {
            if (entry.isDirectory()) continue;
            if (!entry.isFile()) throw Error('Expected regular file: '+entry.name);
            const file = join(entry.parentPath,entry.name);
            const path = relative(directory,file).split(sep).join('/');
            const bytes = readFileSync(file);
            const js = path.endsWith('.js');
            await db.execute('INSERT INTO module VALUES (?,?,?,?)',[++moduleId,path,digest(bytes),js ? null : bytes]);
            if (js) await index(moduleId,path,bytes.toString('utf8'));
        }
        await db.execute('CREATE INDEX descriptor_tag ON definition(tag,name)');
        await indexGrammar(db,grammars);
        await trace.link();
        await db.execute('COMMIT');
    } finally { await db.close(); }
}

export function render(nodes) {
    let source = '';
    const stack = [];
    // Preorder IDs keep siblings in lexical order. Opening and closing
    // each node emits only its own intervening syntax and trivia.
    for (const node of nodes) {
        while (stack.length && stack.at(-1).id !== node.parent_id) source += stack.pop().tail;
        if ((stack.at(-1)?.id ?? null) !== node.parent_id) throw Error('Invalid AST parent');
        source += node.prefix ?? '';
        stack.push(node);
    }
    while (stack.length) source += stack.pop().tail;
    return Buffer.from(source);
}

export async function restore(database,directory) {
    closeSync(openSync(database,'r'));
    const db = openNodeSQLite(database);
    try {
        await db.execute('PRAGMA query_only=ON');
        mkdirSync(directory);
        const nodes = 'SELECT id,parent_id,prefix,tail FROM ast_node WHERE module_id=? ORDER BY id';
        for (const {id,path,sha256,asset} of await db.query('SELECT * FROM module ORDER BY id')) {
            if (path.split('/').some(part=>!part || part==='.' || part==='..' || /[\\:]/.test(part))) {
                throw Error('Invalid module path: '+path);
            }
            const bytes = asset ?? render(await db.query(nodes,[id]));
            if (digest(bytes)!==sha256) throw Error('Content mismatch: '+path);
            const target = join(directory,path);
            mkdirSync(dirname(target),{recursive:true});
            writeFileSync(target,bytes,{flag:'wx'});
        }
    } finally { await db.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const [command,database,destination] = process.argv.slice(2);
    if (command==='capture' && database && !destination) await capture(database);
    else if (command==='restore' && database && destination) await restore(database,destination);
    else throw Error('Expected capture <new.sqlite> or restore <database.sqlite> <new-directory>');
}
