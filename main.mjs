import {Bag,Gramlot,GramlotBuilder,bundledCollections} from '@gramlot/gramlot';
import barcodes from '/collections/barcodes/assets/index.js';
import typst from '/collections/typst/assets/index.js';
import {loadStudioIndex} from './studio-client.mjs';
import {listExamples,saveExample} from './theme-client.mjs';
import {data} from './data.js';

const collections = [...bundledCollections,typst,barcodes];
const app = new Gramlot({document,transport:false,collections});
const {components,origins} = await loadStudioIndex(data.snapshot).catch(error=>{
    const builder = new GramlotBuilder(null,{collections});
    const status = builder.root.div({role:'alert',padding:'2rem'});
    status.h2('Gramlot Studio could not open the component index');
    status.p('Check that browser storage and Web Workers are enabled, then reload the page.');
    status.pre(error.message);
    app.src.startSource(builder.toTytx());
    throw error;
});
const library = new Bag();
const componentByPath = new Map(), byTag = new Map(), uses = new Map();
for (const c of components.sort((a,b)=>a.collection.localeCompare(b.collection)||a.name.localeCompare(b.name))) {
    const path = c.collection+'.'+c.name;
    componentByPath.set(path,c);
    byTag.set(c.tag,c);
    if (!library.getItem(c.collection)) library.setItem(c.collection,new Bag(),{caption:c.collection});
    library.setItem(path,null,{caption:c.name});
}
for (const p of origins) {
    if (p.node_id===null) continue;
    if (!uses.has(p.node_id)) uses.set(p.node_id,new Set());
    uses.get(p.node_id).add(byTag.get(p.tag).name);
}
function showCode(node,{method}) {
    const item = node.getRelativeData('.current.methods')?.getNode(method || 'descriptor');
    node.setRelativeData('.location',item?.attr.path ?? '');
    node.setRelativeData('.code',item?.attr.source ?? '');
}
function showImpact(node,{row}) {
    const item = row && node.getRelativeData('.current.params')?.getNode(row);
    node.setRelativeData('.signature',item ? item.attr.signature : '');
    node.setRelativeData('.impactTitle',item ? 'Shared definition · '+item.attr.name : 'Impact');
    node.setRelativeData('.impactText',item ? item.attr.others : 'Select a parameter to see which other components use its definition.');
}

const local = new Map();
let storageError = '';
try {
    for (const row of await listExamples()) local.set(row.id,row);
} catch (error) { storageError = error.message; }

function replace(node,label,build) {
    const target = node.parentNode.staticValue.getNode(label);
    const builder = node.builder;
    const fragment = new builder.source.constructor(null,builder);
    build(builder.wrapSource(fragment));
    const source = app.src.prepareSource(fragment);
    app.src.renderer.validateCandidate(source,{replacingNode:target});
    target.setValue(source);
}

function editable(component) {
    return Object.entries(component.parameters).filter(([name,spec])=>
        (spec.enum && spec.enum.every(v=>typeof v==='string')) || spec.dtype==='B' || ['lbl','placeholder','icon'].includes(name));
}

function validate(component,params) {
    if (!params || Object.getPrototypeOf(params)!==Object.prototype) throw Error('Expected a JSON object');
    const allowed = new Map(editable(component));
    for (const [name,value] of Object.entries(params)) {
        const spec = allowed.get(name);
        if (!spec) throw Error('Unsupported parameter: '+name);
        if (spec.enum ? !spec.enum.includes(value) : spec.dtype==='B' ? typeof value!=='boolean' :
            typeof value!=='string' || /^[=^]/.test(value) || (name==='icon' && !/^[a-zA-Z0-9_-]+$/.test(value)))
            throw Error('Invalid value for '+name);
    }
}

function applyParameters(source,tag,params) {
    let count = 0;
    for (const child of source.getNodes()) {
        if (child.attr._meta?.render_tag===tag) {
            child.setAttr(params);
            count++;
        }
        if (child.staticValue instanceof Bag) count += applyParameters(child.staticValue,tag,params);
    }
    return count;
}

function exampleComponent(node) {
    const c = componentByPath.get(node.getRelativeData('.path'));
    return app.getCollection(c.collection).components.find(item=>item.name===c.name);
}

function loadExample(node,selected) {
    const component = exampleComponent(node);
    const row = local.get(selected);
    const definition = row ? JSON.parse(row.definition) :
        {base:component.examples[Number(selected.slice(1))].title,params:{}};
    node.setRelativeData('.id',row?.id ?? null);
    node.setRelativeData('.base',definition.base);
    node.setRelativeData('.title',definition.title ?? definition.base);
    node.setRelativeData('.fields',new Bag());
    for (const [name] of editable(component))
        node.setRelativeData('.fields.'+name,String(definition.params[name] ?? ''));
    node.setRelativeData('.draft',crypto.randomUUID());
    node.setRelativeData('.revision',crypto.randomUUID());
}

class StudioLogic {
    exampleList(node,{path,section}) {
        if (section!=='examples' || !componentByPath.has(path)) return;
        const changed = node.getRelativeData('.path')!==path;
        node.setRelativeData('.path',path);
        const component = exampleComponent(node);
        const selected = changed?'e0':node.getRelativeData('.id') ?? node.getRelativeData('.selected');
        replace(node,'picker',pane=>{
            const select = pane.select({value:'^.selected',aria_label:'Choose example'});
            component.examples.forEach((example,i)=>select.option(example.title,{value:'e'+i}));
            for (const row of local.values()) if (row.tag===component.tag)
                select.option('Local · '+JSON.parse(row.definition).title,{value:row.id});
        });
        if (node.getRelativeData('.selected')!==selected) node.setRelativeData('.selected',selected);
        else if (changed) loadExample(node,selected);
    }
    exampleFields(node) {
        const fields = editable(exampleComponent(node));
        replace(node,'fields',pane=>{
            const form = pane.div({datapath:'.fields'});
            if (!fields.length) form.div('This example has no configurable presentation parameters.');
            for (const [name,spec] of fields) {
                const attrs = {value:'^.'+name,aria_label:name};
                if (spec.enum || spec.dtype==='B') {
                    const label = form.html_label();
                    label.span(name);
                    const select = label.select(attrs);
                    select.option('As in example',{value:''});
                    for (const value of spec.enum ?? ['true','false']) select.option(value,{value});
                } else form.textbox({...attrs,lbl:name,live:true,placeholder:'As in example'});
            }
        });
    }
    chooseExample(node,{selected}) {
        if (selected) loadExample(node,selected);
    }
    newExample(node) {
        node.setRelativeData('.id',null);
        node.setRelativeData('.title',node.getRelativeData('.title')+' copy');
        node.setRelativeData('.status','New local draft');
    }
    tryExample(node) { node.setRelativeData('.revision',crypto.randomUUID()); }
    renderExample(node) {
        node.setRelativeData('.validated',null);
        try {
            const component = exampleComponent(node);
            const params = {};
            for (const [name,spec] of editable(component)) {
                const value = node.getRelativeData('.fields.'+name);
                if (value) params[name] = spec.dtype==='B' ? value==='true' : value;
            }
            validate(component,params);
            const base = component.examples.find(e=>e.title===node.getRelativeData('.base'));
            if (!base) throw Error('Original example unavailable');
            const previous = node.getRelativeData('.mounted');
            const path = previous==='sampleA'?'sampleB':'sampleA';
            node.setRelativeData('.'+path,new Bag());
            replace(node,'sample',pane=>{
                const host = pane.div({datapath:'.'+path,height:'100%'});
                base.build(host);
                if (Object.keys(params).length && !applyParameters(host.value,component.tag,params))
                    throw Error('This example creates its widget indirectly');
            });
            node.setRelativeData('.mounted',path);
            if (previous) node.setRelativeData('.'+previous,null);
            node.setRelativeData('.validated',JSON.stringify(params));
            node.setRelativeData('.status',storageError || 'Preview ready');
        } catch (error) { node.setRelativeData('.status',error.message); }
    }
    async saveExample(node) {
        const title = node.getRelativeData('.title')?.trim();
        if (!title) { node.setRelativeData('.status','Enter an example name'); return; }
        node.setRelativeData('.revision',crypto.randomUUID());
        const validated = node.getRelativeData('.validated');
        if (!validated || storageError) return;
        const {tag} = exampleComponent(node);
        const id = node.getRelativeData('.id') ?? crypto.randomUUID();
        const definition = JSON.stringify({title,base:node.getRelativeData('.base'),params:JSON.parse(validated)});
        const revision = node.getRelativeData('.revision');
        const row = {tag,id,definition};
        node.setRelativeData('.busy',true);
        try {
            await saveExample(row);
            local.set(id,row);
            if (tag!==exampleComponent(node).tag || node.getRelativeData('.revision')!==revision) return;
            node.setRelativeData('.id',id);
            node.setRelativeData('.version',crypto.randomUUID());
            node.setRelativeData('.status','Saved locally');
        } catch (error) { node.setRelativeData('.status',error.message); }
        finally { node.setRelativeData('.busy',false); }
    }
    inspect(node,{path}) {
        const c = componentByPath.get(path);
        node.setRelativeData('.empty',!c);
        if (!c) {
            node.setRelativeData('.current',new Bag({params:new Bag(),imports:new Bag(),methods:new Bag(),name:'Select a component',collection:'Library',
                description:'Choose a component in the tree to inspect its implementation.'}));
            return;
        }
        const {description,source,path:location,methods,dependencies,theme} = data.details[c.tag];
        const bindings = new Bag();
        node.setRelativeData('.noTheme',!theme);
        node.setRelativeData('.examples.bindingsOpen',false);
        if (theme) {
            for (const {type,axis,variable,...entry} of theme.inputs) {
                bindings.setItem('r'+bindings.length,null,{...entry,dtype:type,axis:axis ?? '—',variable:variable ?? '—'});
            }
        }
        const states = theme ? 'States · '+theme.states.join(', ')+'   |   Unsupported · '+theme.unsupported.join(', ') : '';
        const rows = new Bag(), code = new Bag(), imports = new Bag();
        code.setItem('descriptor',null,{caption:'Definition',path:location,source});
        methods.forEach((m,i)=>code.setItem('m'+i,null,{caption:m.name,path:m.path,source:m.source}));
        dependencies.forEach((d,i)=>imports.setItem('d'+i,null,d));
        for (const p of origins.filter(p=>p.tag===c.tag)) {
            const names = [...(uses.get(p.node_id) ?? [])].filter(name=>name!==c.name).sort();
            const scope = {parameters:'Self',childParameters:'Children',descendantParameters:'Descendants'}[p.scope];
            const spec = data.details[c.tag].fields[p.scope+'.'+p.name];
            const dtype = Array.isArray(spec.dtype) ? spec.dtype.join(' / ') : spec.dtype ?? spec.annotation?.name ?? '—';
            const signature = Object.entries(spec).map(([field,v])=>field+' = '+JSON.stringify(v)).join('  ·  ');
            rows.setItem('p'+rows.length,null,{scope,name:p.name,owner:p.owner,kind:p.kind,dtype,signature,count:names.length,
                others:p.node_id===null?'Unresolved origin':names.join(', ') || 'Only this component uses this definition.'});
        }
        node.setRelativeData('.current',new Bag({collection:c.collection,name:c.name,description,guide:data.details[c.tag].guide,
            params:rows,methods:code,imports,bindings,states,
            importsCaption:dependencies.length+' imports in the defining module'+(location.includes('chart-types/')?' and chart factory':''),
            message:rows.length ? rows.length+' parameters · Select a row to inspect shared use.' : 'No declared parameters.'}));
        node.setRelativeData('.method','descriptor');
        node.setRelativeData('.row',null);
        showCode(node,{method:'descriptor'});
        showImpact(node,{row:null});
    }
    showCode(node,{selection}) { showCode(node,{method:selection}); }
    showImpact(node,args) { showImpact(node,args); }
}
app.src.logicRegistry.register(StudioLogic,{group:'studio',resource:'studio:inspection'});
const active = sessionStorage.getItem('studio.theme');
const currentTheme = active && Bag.fromTytx(active);
const theme = currentTheme && currentTheme.getItem('recipe.algorithm')==='ant' ? currentTheme : null;
app.data.setItem('studio.themeStyle',theme?.getItem('style') ?? '');
app.data.setItem('studio.themeMode',theme?.getItem('mode') ?? '');
app.data.setItem('studio.themeLabel',theme ? theme.getItem('name')+' · '+theme.getItem('mode') : 'Default theme');
app.data.setItem('studio.examples',new Bag({busy:false,bindingsOpen:false}));
app.data.setItem('studio.search','');
app.data.setItem('studio.current',new Bag({bindings:new Bag(),params:new Bag(),imports:new Bag(),methods:new Bag()}));
app.data.setItem('studio.library',library);
app.data.setItem('studio.summary',library.length+' collections  ·  '+components.length+' components');
app.data.setItem('studio.catalog.components.selectedPath','buttons.button');
app.src.startSource(data.wire);
export {app};
