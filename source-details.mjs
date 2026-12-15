import {createHash} from 'node:crypto';
import {render} from './component-designer.mjs';

const child = (node,field)=>node.children.find(n=>n.field===field);
const implementation = obj=>child(obj.children.find(n=>n.kind==='Property' && n.name==='implementation'),'value');
const text = n=>n.module.source.slice(n.start,n.end);
const location = n=>n.module.path+':'+n.line;

// AST positions are UTF-16 offsets. Reconstruct only from archive data, never
// from an imported module or the current working tree.
async function readModule(adapter,module,byId,imports) {
    const rows = await adapter.query(`SELECT id,parent_id,field,kind,start,end,name,prefix,tail
        FROM ast_node WHERE module_id=? ORDER BY id`,[module.id]);
    const bytes = render(rows);
    if (createHash('sha256').update(bytes).digest('hex')!==module.sha256) {
        throw Error('Content mismatch: '+module.path);
    }
    module.source = bytes.toString('utf8');
    module.bindings = new Map();
    module.dependencies = [];
    let line = 1, next = module.source.indexOf('\n');
    for (const n of rows) {
        while (next!==-1 && next<n.start) {
            line++;
            next = module.source.indexOf('\n',next+1);
        }
        const dep = imports.get(n.id);
        if (dep) module.dependencies.push({
            name:dep.specifier ?? module.source.slice(n.start,n.end),
            path:dep.path ?? module.path+':'+line,status:dep.status
        });
        const parent = byId.get(n.parent_id);
        // Keep method bodies as literal source, without treating nested classes
        // inside methods as methods of the component.
        if (n.parent_id!==null && (!parent || parent.kind==='MethodDefinition' && n.field!=='key')) continue;
        n.module = module;
        n.line = line;
        n.children = [];
        byId.set(n.id,n);
        parent?.children.push(n);
    }
    for (const statement of rows[0].children) {
        const node = child(statement,'declaration') ?? statement;
        if (node.kind==='ImportDeclaration') {
            for (const spec of node.children.filter(s=>s.kind==='ImportSpecifier')) {
                module.bindings.set(child(spec,'local').name,{
                    target:imports.get(node.id).module_id,imported:child(spec,'imported').name
                });
            }
        } else if (node.kind==='VariableDeclaration') {
            for (const d of node.children) module.bindings.set(d.name,child(d,'init'));
        } else if (node.kind==='FunctionDeclaration') {
            module.bindings.set(node.name,node);
        }
    }
}

// Follow each implementation and its factory calls, stopping at class members.
// The registry's base, mixin and ChartView links come from component_source.
function collectMethods(roots,modules) {
    const methods = [], seen = new Set();
    function visit(n,owner) {
        if (!n || seen.has(n.id)) return;
        seen.add(n.id);
        if (n.kind==='MethodDefinition') {
            const key = child(n,'key');
            const modifiers = n.module.source.slice(n.start,key.start);
            const prefix = /^static\s/.test(modifiers) ? 'static ' : '';
            const accessor = modifiers.match(/(?:get|set)\s+$/)?.[0] ?? '';
            methods.push({name:prefix+owner+'.'+accessor+text(key),path:location(n),source:text(n)});
        } else if (n.kind==='Identifier') {
            const ref = n.module.bindings.get(n.name);
            if (!ref) return;
            const declaration = ref.imported ? modules.get(ref.target)?.bindings.get(ref.imported) : ref;
            if (['FunctionDeclaration','ArrowFunctionExpression','FunctionExpression'].includes(declaration?.kind)) {
                visit(declaration,n.name);
            }
        } else if (n.kind==='ClassExpression' || n.kind==='ClassDeclaration') {
            visit(child(n,'superClass'),owner);
            for (const method of child(n,'body').children) {
                if (method.kind==='MethodDefinition') visit(method,owner);
            }
        } else if (n.kind==='CallExpression') {
            for (const c of n.children) {
                if (c.field==='callee' || c.kind==='CallExpression' || c.kind==='ClassExpression') visit(c,owner);
            }
        } else if (n.kind==='BlockStatement') {
            for (const s of n.children) {
                if (s.kind==='ReturnStatement') visit(child(s,'argument'),owner);
                if (s.kind==='ClassDeclaration') visit(s,owner);
            }
        } else if (['FunctionDeclaration','ArrowFunctionExpression','FunctionExpression'].includes(n.kind)) {
            visit(child(n,'body'),owner);
        }
    }
    for (const [node,owner] of roots) visit(node,owner);
    return methods;
}

export async function sourceDetails(adapter) {
    const imports = new Map((await adapter.query(`SELECT d.node_id,d.specifier,t.status,t.module_id,m.path
        FROM dependency d JOIN import_target t USING(node_id) LEFT JOIN module m ON m.id=t.module_id`))
        .map(row=>[row.node_id,row]));
    const modules = new Map(), byId = new Map();
    for (const module of await adapter.query('SELECT id,path,sha256 FROM module WHERE asset IS NULL ORDER BY id')) {
        await readModule(adapter,module,byId,imports);
        modules.set(module.id,module);
    }
    const shared = new Map();
    for (const row of await adapter.query('SELECT * FROM component_source ORDER BY rowid')) {
        if (!shared.has(row.tag)) shared.set(row.tag,[]);
        const node = byId.get(row.node_id);
        if (node) shared.get(row.tag).push([row.role==='template'?implementation(node):node,row.name]);
    }
    const details = {};
    for (const c of await adapter.query(`SELECT c.tag,c.name,c.descriptor_id,o.factory_id,o.record_id
        FROM component c LEFT JOIN chart_origin o USING(tag) ORDER BY c.tag`)) {
        const call = byId.get(c.descriptor_id);
        if (!call) throw Error('Missing component declaration: '+c.tag);
        const record = byId.get(c.record_id);
        const factory = byId.get(c.factory_id);
        const roots = [[implementation(child(call,'arguments')),c.name],...shared.get(c.tag) ?? []];
        const fragments = record ? [record,factory] : [call];
        details[c.tag] = {
            path:location(fragments[0]),
            source:record ? fragments.map(n=>'// '+location(n)+'\n'+text(n)).join('\n\n') : text(call),
            methods:collectMethods(roots,modules),
            dependencies:fragments.flatMap(n=>n.module.dependencies)
        };
    }
    return details;
}
