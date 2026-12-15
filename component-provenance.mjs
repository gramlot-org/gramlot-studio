import {insertRows} from './rows.mjs';
import {posix} from 'node:path';

const prop = (obj,key) => obj?.properties?.find(p=>!p.computed && p.key?.name===key)?.value;
const literal = (obj,key) => prop(obj,key)?.value;
const member = (node,key) => node?.type==='MemberExpression' && !node.computed && node.property.name===key;

// Only inspect top-level bindings. No imports are executed during capture.
export function provenance(db) {
    const modules = new Map(), owners = new WeakMap(), calls = new Map();
    const id = n => owners.get(n).ids.get(n);
    function module(path,tree,ids) {
        const scope = {ids,bindings:new Map(),exports:new Map(),parameters:new Map()};
        modules.set(path,scope);
        function remember(n) {
            owners.set(n,scope);
            if (n.type==='CallExpression' && n.callee.name==='defineComponent') calls.set(id(n),n);
            for (const v of Object.values(n)) {
                if (Array.isArray(v)) { for (const item of v) if (item?.type) remember(item); }
                else if (v?.type) remember(v);
            }
        }
        remember(tree);
        for (const statement of tree.body) {
            const n = statement.declaration ?? statement;
            if (statement.type==='ExportDefaultDeclaration') scope.exports.set('default',n);
            if (n.type==='ImportDeclaration') {
                for (const s of n.specifiers) {
                    scope.bindings.set(s.local.name,s);
                    if (n.source.value.startsWith('.')) {
                        target.set(s,posix.join(posix.dirname(path),n.source.value));
                    }
                }
            } else if (n.type==='ExportNamedDeclaration') {
                for (const s of n.specifiers) scope.exports.set(s.exported.name,s.local);
            } else if (n.type==='ExpressionStatement' && n.expression.operator==='=' &&
                member(n.expression.left,'parameters')) {
                scope.parameters.set(n.expression.left.object.name,n.expression.right);
            } else {
                for (const declaration of n.declarations ?? [n]) {
                    if (!declaration.id?.name) continue;
                    const value = declaration.init ?? declaration;
                    scope.bindings.set(declaration.id.name,value);
                    if (statement.type==='ExportNamedDeclaration') scope.exports.set(declaration.id.name,value);
                }
            }
        }
    }

    function resolve(n,seen=new Set()) {
        if (n?.type!=='Identifier') return n;
        if (seen.has(n)) return;
        seen.add(n);
        const binding = owners.get(n).bindings.get(n.name);
        if (!binding) return;
        if (binding.type==='ImportSpecifier' || binding.type==='ImportDefaultSpecifier') {
            const path = target.get(binding);
            return resolve(modules.get(path)?.exports.get(binding.imported?.name ?? 'default'),seen);
        }
        return resolve(binding,seen);
    }
    const target = new WeakMap();
    async function imports() {
        await db.execute(`
          CREATE TABLE import_target (
            node_id INTEGER PRIMARY KEY REFERENCES dependency, module_id INTEGER REFERENCES module,
            status TEXT NOT NULL
          );
        `);
        const targets = [];
        const files = new Map((await db.query('SELECT path,id FROM module')).map(r=>[r.path,r.id]));
        for (const d of await db.query(`SELECT d.*,m.path FROM dependency d JOIN ast_node a ON a.id=d.node_id
            JOIN module m ON m.id=a.module_id`)) {
            const relative = d.specifier?.startsWith('.');
            const path = relative && posix.join(posix.dirname(d.path),d.specifier);
            const file = files.get(path);
            targets.push([d.node_id,file ?? null,file?'local':d.specifier===null?'dynamic':
                !relative || path.startsWith('../')?'external':'missing']);
        }
        await insertRows(db,'import_target',targets);
    }

    // Follow the registered map call through the exported type array to each
    // default export. Verify both generated identities against the Builder.
    function charts() {
        const scope = modules.get('charts.js');
        if (!scope) return new Map();
        const result = new Map();
        const collection = scope.exports.get('default')?.arguments?.[0];
        const spread = prop(collection,'components')?.elements.find(e=>
            e.type==='SpreadElement' && e.argument.name==='chartTypeElements');
        const mapped = resolve(spread?.argument);
        if (!member(mapped?.callee,'map')) return result;
        const factory = resolve(mapped.arguments[0]);
        const call = factory?.body?.body?.find(s=>s.type==='ReturnStatement')?.argument;
        const types = resolve(mapped.callee.object);
        if (!call || !calls.has(id(call)) || types?.type!=='ArrayExpression') return result;
        for (const item of types.elements) {
            const record = resolve(item);
            const key = literal(record,'id');
            if (typeof key!=='string' || !key) continue;
            const name = 'chart'+key[0].toUpperCase()+key.slice(1);
            const tag = 'gramlot-chart-'+key.replace(/([a-z])([A-Z])/g,'$1-$2').toLowerCase();
            if (result.has(tag)) throw Error('Ambiguous chart type: '+tag);
            result.set(tag,{name,call,record,factory,key});
        }
        return result;
    }

    // Enumerate only literal lists, map/flatMap keys and string templates.
    // Unsupported expressions stay unresolved. Never run the callback.
    function entries(expr,emit,env=new Map()) {
        if (expr?.type!=='CallExpression') return;
        const [fn] = expr.arguments;
        if (fn?.type!=='ArrowFunctionExpression' || fn.params.length!==1) return;
        const list = resolve(expr.callee.object);
        if (list?.type!=='ArrayExpression') return;
        for (const item of list.elements) {
            if (typeof item?.value!=='string') continue;
            const vars = new Map(env).set(fn.params[0].name,item.value);
            if (member(expr.callee,'flatMap') && fn.body.type==='ArrayExpression') {
                for (const pair of fn.body.elements) {
                    if (pair.type==='SpreadElement') entries(pair.argument,emit,vars);
                    else emitKey(pair,vars,emit);
                }
            } else if (member(expr.callee,'map')) emitKey(fn.body,vars,emit);
        }
    }

    function emitKey(pair,vars,emit) {
        if (pair.type!=='ArrayExpression') return;
        const [key] = pair.elements;
        if (key.type==='Identifier' && vars.has(key.name)) emit(vars.get(key.name),key);
        if (key.type==='TemplateLiteral' && key.expressions.every(e=>vars.has(e.name))) {
            const name = key.expressions.reduce((s,e,i)=>s+vars.get(e.name)+key.quasis[i+1].value.cooked,
                key.quasis[0].value.cooked);
            emit(name,key);
        }
    }

    async function link() {
        await imports();
        await db.execute(`
          CREATE TABLE chart_origin (
            tag TEXT PRIMARY KEY REFERENCES component, type_id TEXT UNIQUE NOT NULL,
            factory_id INTEGER NOT NULL REFERENCES ast_node, record_id INTEGER NOT NULL REFERENCES ast_node
          );
          CREATE TABLE component_source (
            tag TEXT REFERENCES component, role TEXT, name TEXT, node_id INTEGER REFERENCES ast_node,
            PRIMARY KEY(tag,role,name)
          );
          CREATE TABLE parameter_origin (
            tag TEXT, scope TEXT, name TEXT, kind TEXT NOT NULL, owner TEXT, node_id INTEGER REFERENCES ast_node,
            PRIMARY KEY(tag,scope,name), FOREIGN KEY(tag,scope,name) REFERENCES parameter
          );
          CREATE VIEW parameter_impact AS
            SELECT a.tag,a.scope,a.name,b.tag AS affected_tag,b.scope AS affected_scope,b.name AS affected_name
            FROM parameter_origin a JOIN parameter_origin b ON a.node_id=b.node_id;
          CREATE INDEX origin_source ON parameter_origin(node_id);
        `);
        const generated = charts();
        const sources = [], origins = [], chartsFound = [];
        for (const {tag,name,collection} of await db.query('SELECT * FROM component')) {
            const matches = await db.query('SELECT node_id FROM definition WHERE name=? AND tag=?',[name,tag]);
            const g = collection==='charts' && generated.get(tag);
            if (matches.length>1 || (g && matches.length)) throw Error('Ambiguous descriptor: '+tag);
            const call = g && g.name===name ? g.call : calls.get(matches[0]?.node_id);
            const fields = new Map();
            function add(scope,key,kind,owner,n) {
                fields.set(scope+'.'+key,[kind,owner,id(n)]);
            }
            function read(obj,kind,owner,scope='parameters',seen=new Set()) {
                const value = resolve(obj);
                if (!value || seen.has(value)) return;
                seen.add(value);
                if (member(value,scope)) {
                    const base = resolve(value.object);
                    if (base && calls.has(id(base))) {
                        read(prop(base.arguments[0],scope),'inherited',value.object.name,scope,seen);
                    } else if (base) {
                        read(owners.get(base).parameters.get(value.object.name),kind,value.object.name,scope,seen);
                    }
                }
                if (member(value.callee,'fromEntries') && value.callee.object.name==='Object') {
                    entries(value.arguments[0],(key,n)=>add(scope,key,'generated',owner,n));
                }
                for (const p of value.properties ?? []) {
                    if (p.type==='SpreadElement') {
                        read(p.argument,kind,owner,scope,seen);
                    } else if (!p.computed) add(scope,p.key.name ?? p.key.value,kind,owner,p);
                }
            }
            function shared(ref,role) {
                if (member(ref,'base')) ref = prop(resolve(ref.object)?.arguments?.[0],'base');
                const n = resolve(ref);
                if (!ref) return;
                const label = ref.name ?? '<inline>';
                sources.push([tag,role,label,n ? id(n) : null]);
                if (n) read(owners.get(n).parameters.get(n.id?.name ?? label),role,label);
            }
            if (call) {
                await db.execute('UPDATE component SET descriptor_id=? WHERE tag=?',[id(call),tag]);
                const obj = call.arguments[0];
                if (g) {
                    chartsFound.push([tag,g.key,id(g.factory),id(g.record)]);
                    const view = resolve(prop(obj,'base').object).arguments[0];
                    sources.push([tag,'template','ChartView',id(view)]);
                    shared(prop(view,'base'),'base');
                    read(prop(view,'parameters'),'inherited','ChartView');
                    for (const role of prop(g.record,'syntax').elements) {
                        const field = literal(role,'parameter');
                        add('parameters',field==='valueFields'?literal(role,'name'):field,'generated',g.key,role);
                    }
                } else {
                    const props = new Map();
                    for (const p of obj.properties) {
                        if (p.type==='SpreadElement') {
                            for (const item of resolve(p.argument)?.properties ?? []) {
                                props.set(item.key?.name,[item.value,p.argument.name]);
                            }
                        } else if (!p.computed) props.set(p.key.name,[p.value,null]);
                    }
                    shared(props.get('base')?.[0],'base');
                    for (const ref of props.get('mixins')?.[0].elements ?? []) shared(ref,'mixin');
                    for (const scope of ['parameters','childParameters','descendantParameters']) {
                        const [value,owner] = props.get(scope) ?? [];
                        const sharedName = owner ?? (value?.type==='Identifier' ? value.name : null);
                        read(value,sharedName?'shared':'direct',sharedName ?? name,scope);
                    }
                    const variants = resolve(prop(obj,'variants'));
                    if (variants) add('parameters','variant','generated','variants',variants);
                }
            }
            for (const p of await db.query('SELECT scope,name FROM parameter WHERE tag=?',[tag])) {
                const data = fields.get(p.scope+'.'+p.name) ?? ['unresolved',null,null];
                origins.push([tag,p.scope,p.name,...data]);
            }
        }
        await insertRows(db,'chart_origin',chartsFound);
        await insertRows(db,'component_source',sources);
        await insertRows(db,'parameter_origin',origins);
    }
    return {module,link};
}
