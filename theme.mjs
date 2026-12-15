import {iconDraftRows,changeIconDraft} from './core/js/src/components/catalog-icon-selection.js';
import {iconPresetContract,iconStateGroups,iconPresetDeclarations,validateIconPreset} from './core/js/src/icon-presets.js';
import {Gramlot,Bag,bundledCollections} from '@gramlot/gramlot';
import {generate} from '@gramlot/libraries/antColors';
import {steps,antPalettes,accentSteps,ink} from './core/js/src/ant-palette.js';
import barcodes from '/collections/barcodes/assets/index.js';
import typst from '/collections/typst/assets/index.js';
import {initialStates,stateVariables,stateSheet,buttonOpacity} from './core/js/src/theme-states.js';
import {showcaseThemes} from './core/js/src/showcase-themes.js';
import {widgetVariables,widgetRules,updateWidgets} from './theme-widgets.mjs';
import {bases,baseStyle,styleOutput,surfaceVariables,typeVariables} from './theme-style.mjs';
import {generateTheme} from './theme-engine.mjs';
import {listThemes,saveTheme} from './theme-client.mjs';
import {data} from './data.js';

function iconDefaults() {
    return {iconPreset:iconPresetContract.defaults,iconSet:''};
}
function iconSelection(ids) {
    const selection = new Bag();
    selection.setItem('sets',[]);
    selection.setItem('names',[]);
    selection.setItem('assets',[]);
    return ids ? changeIconDraft(selection,ids) : selection;
}
function iconVariables(preset) {
    validateIconPreset('base',preset);
    const css = iconPresetDeclarations(preset);
    return css===iconPresetDeclarations(iconPresetContract.defaults) ? '' : css;
}

const defaultSamples = 'widgets.buttons.button,icons.favorite,icons.bookmark,icons.notification';
const defaults = {widgets:{},style:baseStyle('Standard'),samples:defaultSamples,primary:'#0090ff',algorithm:'ant'};
const accents = ['primary','secondary','tertiary'];
const modes = ['light','dark'];
function regenerate(node) {
    const recipe = node.getRelativeData('.recipe').asDict(false,false,true);
    const variant = recipe.style.branded ? 'default' : recipe.style.defaults.palette;
    const output = generateTheme(generate,variant==='default' ? recipe :
        {primary:antPalettes[variant].seed,light:recipe.light,dark:recipe.dark},data.aliases,
        buttonOpacity(node.getRelativeData('.states').asDict(false,false,true)));
    node.setRelativeData('.generated',new Bag(output));
    const locked = node.getRelativeData('.locked');
    for (const key of accents) {
        node.setRelativeData('.auto.'+key,locked || !recipe[key]);
        node.setRelativeData('.picker.'+key,output.light.colors[key]);
    }
    for (const mode of modes) {
        node.setRelativeData('.auto.'+mode,locked || !recipe[mode]);
        node.setRelativeData('.picker.'+mode,output[mode].colors['bg-container']);
    }
    if (!node.getRelativeData('.roleChoices')) {
        node.setRelativeData('.roleChoices',Object.keys(output.light.colors).sort().map(key=>key+':'+key).join(','));
    }
    const scaleInk = new Bag();
    for (const mode of modes) for (const family of accents) for (const step of steps) {
        const role = family+'-'+step;
        scaleInk.setItem(mode+'.'+role,ink(output[mode].colors[role]));
    }
    node.setRelativeData('.scaleInk',scaleInk);
    node.setRelativeData('.gridStyle',modes.map(mode=>{
        const colors = output[mode].colors;
        return '--td-'+mode+'-surface:'+colors['bg-container']+';--td-'+mode+'-ink:'+colors.text+';';
    }).join(''));
}

// Draft and published rows share a database id but have separate menu entries.
const draftKey = id=>'draft_'+id;
const themeId = key=>key.startsWith('draft_') ? key.slice(6) : key;

function draft(node,id,name,recipe,states) {
    node.setRelativeData('.loading',true);
    try {
        node.setRelativeData('.states',new Bag(states));
        node.setRelativeData('.name',name);
        node.setRelativeData('.editName',name);
        node.setRelativeData('.nameError','');
        lockPalette(node,Boolean(id));
        node.setRelativeData('.recipe',new Bag({...iconDefaults(),widgets:{},style:baseStyle('Standard'),samples:defaultSamples,...recipe}));
        node.setRelativeData('.id',id);
        node.setRelativeData('.status',id?.startsWith('draft_')?'Draft saved':'Opened');
    } finally { node.setRelativeData('.loading',false); }
}

// Preserve write order across worker launches. Supersede queued slider changes
// for the same draft without skipping an explicit Save.
let writes = Promise.resolve();
const pending = new Map();
function persist(node,publish=false) {
    const name = node.getRelativeData('.name').trim();
    if (!name || node.getRelativeData('.nameError')) {
        if (!name) node.setRelativeData('.nameError','Enter a theme name');
        return;
    }
    const key = node.getRelativeData('.id') || crypto.randomUUID();
    const id = themeId(key);
    const draftId = draftKey(id);
    const recipe = revision(node);
    const records = node.getRelativeData('.saved');
    const record = themeRecord(name,recipe);
    if (!publish) {
        records.setItem(draftId,record);
        node.setRelativeData('.id',draftId);
        node.setRelativeData('.status','Saving draft…');
    }
    const change = {id,name,recipe,draft:!publish};
    pending.set(id,change);
    writes = writes.then(async ()=>{
        if (!publish && pending.get(id)!==change) return;
        try {
            await saveTheme(change);
            if (publish) {
                records.setItem(id,record);
                if (pending.get(id)===change) {
                    if (records.getNode(draftId)) records.popNode(draftId);
                    node.setRelativeData('.id',id);
                    node.setRelativeData('.status','Saved locally');
                }
            } else if (pending.get(id)===change && node.getRelativeData('.id')===draftId) {
                node.setRelativeData('.status','Draft saved');
            }
        } catch (error) {
            node.setRelativeData('.status',(publish?'Save failed':'Draft save failed')+' · '+error.message);
        } finally {
            if (pending.get(id)===change) pending.delete(id);
        }
    });
    return writes;
}

function savedStyle(style) {
    return {...baseStyle('Standard'),surface:style.bevel?'bevel':'flat',...style};
}

function themeRecord(name,recipe) {
    return new Bag({name,palette:{...recipe.palette,widgets:recipe.widgets ?? {},style:{...savedStyle(recipe.style),icons:recipe.icons ?? {}}},
        states:recipe.states ?? initialStates});
}

function revision(node) {
    const states = node.getRelativeData('.states').asDict(false,false,true);
    const css = node.getRelativeData('.generated.css') + stateSheet(states);
    const palette = node.getRelativeData('.recipe').asDict(false,false,true);
    const {style,widgets:custom,...colors} = palette;
    const {icons,...settings} = style;
    const effects = surfaceVariables(style)+typeVariables(style)+iconVariables(colors.iconPreset);
    const rules = widgetRules(widgets,custom);
    return {palette:colors,style:settings,icons,widgets:custom,states,css:css+(effects?'\n:root{'+effects+'}':'')+'\n'+rules.map(row=>row.css).join('\n')};
}
function exportCss(node) {
    const name = node.getRelativeData('.name').trim();
    const file = (name.replace(/[^\p{L}\p{N}_-]+/gu,'-') || 'theme')+'.css';
    const {style,icons,css} = revision(node);
    const {sheet} = styleOutput({...style,icons});
    node.rootBuilder.binding.gramlot.utl.inout.saveText(sheet+'\n'+css,file,'text/css;charset=utf-8');
}

function lockPalette(node,locked) {
    node.setRelativeData('.locked',locked);
    node.setRelativeData('.lockIcon',locked?'lock':'unlock');
    node.setRelativeData('.lockLabel',locked?'Unlock theme colors':'Lock theme colors');
}

class ThemeLogic {
    chooseSurface(node) {
        const style = node.getRelativeData('.recipe.style');
        if (node.label!=='flat' && !style.getItem('bevel')) style.setItem('bevel',60);
        style.setItem('surface',node.label);
    }
    chooseBase(node,{name}) {
        if (node.getRelativeData('.loading') || !bases.has(name)) return;
        const values = baseStyle(name).defaults;
        const style = node.getRelativeData('.recipe.style');
        for (const key of Object.keys(style.getItem('min').asDict())) {
            values[key] = Math.max(style.getItem('min.'+key),Math.min(style.getItem('max.'+key),values[key]));
        }
        style.setItem('defaults',new Bag(values));
    }
    iconRows(node,{selection,tab}) {
        if (tab!=='icons') return;
        const {metadata,rows,checked} = iconDraftRows(iconSelection(selection),app._icons,'/resources/themes/gramlot-index/phosphor/');
        node.setRelativeData('.iconRows_meta',metadata);
        node.setRelativeData('.iconRows',rows);
        if (node.getRelativeData('.iconChecked')!==checked) node.setRelativeData('.iconChecked',checked);
    }
    chooseIcons(node,{checked}) {
        if (!node.getRelativeData('.iconRows') || node.getRelativeData('.loading')) return;
        const next = changeIconDraft(iconSelection(node.getRelativeData('.recipe.iconSet')),checked);
        if (next) {
            const ids = [...next.getItem('sets').map(name=>'set:'+name),...next.getItem('names')];
            node.setRelativeData('.recipe.iconSet',ids.join(','));
        }
    }
    iconColumns(node,{mode,compare}) {
        const grid = node.parentNode.grid;
        const cells = grid.getRelativeData(grid.getAttr('structpath')).getItem('view_0.rows_0');
        for (const scheme of modes) for (const weight of ['regular','fill']) {
            cells.getNode('cell_'+scheme+'_'+weight).setAttr({hidden:!compare&&scheme!==mode,width:compare?'12.5%':'25%'});
        }
    }
    previewIconState(node) {
        if (node.getRelativeData('.iconState')!==node.label) node.setRelativeData('.iconState',node.label);
    }
    tryIconColor(node) {
        const field = node.getAttr('data-field');
        node.setRelativeData('.iconState',node.getRelativeData('.iconFields.'+field+'.state'));
        node.setRelativeData('.iconTrial',new Bag({field,role:node.label}));
    }
    endIconTrial(node) {
        node.setRelativeData('.iconTrial',null);
    }
    pickIconColor(node) {
        const field = node.getAttr('data-field');
        node.setRelativeData('.iconTrial',null);
        node.setRelativeData('.iconState',node.getRelativeData('.iconFields.'+field+'.state'));
        node.setRelativeData('.recipe.iconPreset.'+field,node.label);
    }
    iconPalette(node,{mode,preset,generated}) {
        if (!generated) return;
        const names = {text:'Text','text-secondary':'Muted',border:'Border','border-secondary':'Subtle',
            'bg-container':'Surface','bg-elevated':'Raised','bg-base':'Base','bg-layout':'Page',
            'bg-mask':'Mask','bg-spotlight':'Spotlight','text-light-solid':'White','fill-secondary':'Fill'};
        const options = {};
        for (const role of iconPresetContract.colors) {
            const caption = names[role] ?? role.replace(/^(.*)-ink$/,(_,base)=>base.endsWith('-bg') ? base.slice(0,-3)+' ink':'On '+base).replace('-bg-hover',' tint')
                .replace('-bg',' soft').replaceAll('-',' ').replace(/^./,c=>c.toUpperCase());
            options[role] = {caption,style:'--td-swatch:'+generated.getItem(mode+'.colors.'+role)};
        }
        node.setRelativeData('.iconOptions',new Bag(options));
        const fields = new Bag();
        for (const [state,[icon,box]] of Object.entries(iconStateGroups)) {
            for (const path of [icon+'.color',box+'.background',box+'.outline']) {
                fields.setItem(path,new Bag({...options[preset.getItem(path)],state}));
            }
        }
        node.setRelativeData('.iconFields',fields);
    }
    iconStyle(node,{preset,state,generated,trial}) {
        if (!generated) return;
        const values = preset.asDict(false,false,true);
        if (trial) {
            const [group,property] = trial.getItem('field').split('.');
            values[group][property] = trial.getItem('role');
        }
        const css = ['--catalog-workspace-surface:var(--gramlot-color-bg-container)',
            '--catalog-workspace-ink:var(--gramlot-color-text)','--gramlot-icon-original:hidden',
            '--catalog-preview-size:'+values.icon.size+'px','--catalog-preview-radius:'+values.box.radius+'px',
            '--catalog-preview-padding:'+values.box.padding+'px'];
        for (const mode of modes) {
            const color = key=>generated.getItem(mode+'.colors.'+key);
            for (const key of ['bg-container','text']) css.push('--catalog-palette-'+mode+'-'+key+':'+color(key));
            for (const hover of [false,true]) {
                const [icon,box] = iconStateGroups[hover && state==='normal'?'hover':state];
                const prefix = '--catalog-preview-'+(hover?'hover-':'');
                const key = prefix+mode+'-';
                css.push(key+'ink:'+color(values[icon].color),key+'surface:'+color(values[box].background),
                    key+'outline:'+(values[box].border?color(values[box].outline):'transparent'));
                if (mode==='light') css.push(prefix+'opacity:'+values[icon].opacity/100);
            }
        }
        node.setRelativeData('.iconPreviewStyle',css.join(';'));
    }
    readIcon(node,{command,mappings}) {
        const icons = mappings.asDict(false,false,true);
        const replacement = Object.hasOwn(icons,command) ? icons[command] ?? '@omit' : '@inherit';
        node.setRelativeData('.replacement',replacement);
        node.setRelativeData('.commandIcon',replacement==='@omit'?null:icons[command] ?? command);
        node.setRelativeData('.iconSummary',Object.entries(icons).map(([key,value])=>key+' → '+(value ?? 'Hidden')).join(' · '));
    }
    setIcon(node) {
        const icons = node.getRelativeData('.recipe.style.icons');
        const name = node.getRelativeData('.command');
        const replacement = node.getRelativeData('.replacement');
        if (replacement==='@inherit') {
            if (icons.getNode(name)) icons.popNode(name);
        } else icons.setItem(name,replacement==='@omit'?null:replacement);
    }
    setColor(node,{value}) {
        if (node.getRelativeData('.locked')) return;
        const style = node.getRelativeData('.recipe.style');
        if (accents.includes(node.label) && !style.getItem('branded') && style.getItem('defaults.palette')!=='default') {
            node.setRelativeData('.recipe.primary',node.getRelativeData('.generated.light.colors.primary'));
            style.setItem('defaults.palette','default');
        }
        node.setRelativeData('.recipe.'+node.label,value);
    }
    toggleLock(node) {
        if (node.getRelativeData('.nameError')) return;
        lockPalette(node,!node.getRelativeData('.locked'));
    }
    rename(node,{value}) {
        if (node.getRelativeData('.locked') || node.getRelativeData('.loading')) return;
        const name = (value ?? '').trim();
        const error = !name ? 'Enter a theme name' : bases.has(name) || /[:,\n]/.test(name)
            ? 'Choose a unique name without commas or colons.' : '';
        node.setRelativeData('.nameError',error);
        if (error || name===node.getRelativeData('.name')) return;
        node.setRelativeData('.name',name);
        persist(node);
    }
    edited(node) {
        if (!node.getRelativeData('.loading')) persist(node);
    }
    restoreDraft(node) {
        if (session && (!id || !saved.getNode(id) || saved.getItem(id+'.name')!==session.name)) persist(node);
    }
    generate(node) {
        regenerate(node);
    }
    appearance(node,{mode,generated,name,themeId,states}) {
        const settings = states.asDict(false,false,true);
        const appStyle = node.getRelativeData('.recipe.style').asDict(false,false,true);
        const {declarations} = styleOutput(appStyle);
        const iconCss = iconVariables(node.getRelativeData('.recipe.iconPreset').asDict(false,false,true));
        const variables = declarations+';'+surfaceVariables(appStyle)+stateVariables(settings);
        const typeCss = typeVariables(appStyle);
        for (const scheme of modes) {
            node.setRelativeData('.previewStyle.'+scheme,generated.getItem(scheme+'.style')+variables+';'+typeCss+iconCss);
        }
        const colors = generated.getItem(mode+'.colors');
        const bands = new Bag();
        for (const role of [...accents,'primary-bg','primary-border']) {
            const hex = colors.getItem(role);
            bands.setItem(role,new Bag({hex,ink:ink(hex)}));
        }
        node.setRelativeData('.bands',bands);
        const style = generated.getItem(mode+'.style')+variables;
        sessionStorage.setItem('studio.theme',new Bag({
            name,mode,id:themeId,states:settings,recipe:node.getRelativeData('.recipe').asDict(false,false,true),
            style:style+';'+typeCss+iconCss
        }).toTytx());
        node.setRelativeData('.editorStyle',style);
    }
    display(node,{mode,compare,tab,widget}) {
        node.setRelativeData('.showWidget',widgets.has(widget));
        node.setRelativeData('.overview',!widgets.has(widget));
        node.setRelativeData('.hideLight',!compare && mode==='dark');
        node.setRelativeData('.hideDark',!compare && mode==='light');
        node.setRelativeData('.paletteOpen',tab!=='preview');
    }
    colorGroups(node,{search,choices}) {
        if (!choices) return;
        const builder = node.builder;
        const fragment = new builder.source.constructor(null,builder);
        const host = builder.wrapSource(fragment);
        const groups = new Map();
        const query = search.trim().toLowerCase();
        for (const role of Object.keys(node.getRelativeData('.generated.light.colors').asDict(false,false,true))) {
            const family = role.split('-')[0];
            const label = ({bg:'Backgrounds',fill:'Fills',border:'Borders',shadow:'Effects',
                text:'Text and links',link:'Text and links'})[family] ?? family[0].toUpperCase()+family.slice(1);
            if (!(label+' '+role).toLowerCase().includes(query)) continue;
            if (!groups.has(label)) groups.set(label,[]);
            groups.get(label).push(role);
        }
        if (!groups.size) host.p('No matching colors');
        for (const [label,roles] of groups) {
            const group = host.section();
            const header = group.div({class:'td-color-row td-color-header'});
            header.strong(label);
            header.strong('Light',{hidden:'^.hideLight'});
            header.strong('Dark',{hidden:'^.hideDark'});
            for (const role of roles) {
                const row = group.div({class:'td-color-row'});
                row.span(role);
                for (const mode of modes) {
                    const value = '^.generated.'+mode+'.colors.'+role;
                    const cell = row.div({class:'td-'+mode,hidden:mode==='light'?'^.hideLight':'^.hideDark'});
                    cell.div({class:'td-color-chip',background:value});
                    cell.span(value,{class:'td-hex'});
                }
            }
        }
        node.parentNode.staticValue.getNode('colorGroups').setValue(app.src.prepareSource(fragment));
    }
    chooseState(node,{value}) {
        node.setRelativeData('.state',value ? node.label : 'normal');
    }
    statePreview(node,{state}) {
        node.setRelativeData('.normalOnly',state==='normal');
        for (const key of Object.keys(initialStates)) {
            node.setRelativeData('.stateChecks.'+key,key===state);
            node.setRelativeData('.hideState.'+key,key!==state);
        }
        node.setRelativeData('.layerActive',true);
        node.setRelativeData('.noTransition',state!=='hover' && state!=='pressed');
        const toggle = state==='selected' || state==='checked';
        node.setRelativeData('.toggleState',toggle);
        node.setRelativeData('.stateTitle',state[0].toUpperCase()+state.slice(1));
    }
    stateExamples(node,{checks,mode,active}) {
        const target = node.parentNode.staticValue.getNode('examples');
        const builder = node.builder;
        const fragment = new builder.source.constructor(null,builder);
        const root = builder.wrapSource(fragment);
        const icons = [];
        for (const path of (checks || '').split(',').filter(Boolean)) {
            const {widget,icon} = sampleLibrary.getNode(path).attr;
            if (icon) {
                icons.push(icon);
                continue;
            }
            const host = root.div({class:compactSamples.has(widget)?'td-state-actions':'td-state-actions td-state-fill',
                datapath:'.samples.'+mode+'.'+(active?'active':'normal')+'.'+widget});
            if (widget==='button') host.button('Save',{icon:'save'});
            else if (widget==='checkbox') {
                host.checkbox({lbl:'Notifications',value:active?'^designer.toggleState':false, 'data-state-target':'true'});
            } else if (widget==='toggleButton') {
                host.toggleButton('Pinned',{icon:'pin',readonly:true,value:active?'^designer.toggleState':false});
            } else {
                const component = widgets.get(widget);
                component.examples[0].build(host);
                for (const child of host.value.getNodes()) {
                    if (child.attr._meta?.render_tag===component.tag) child.setAttr({'data-state-target':'true'});
                }
            }
        }
        if (icons.length) {
            const group = root.div({class:'td-state-icons'});
            for (const icon of icons) group.button({icon,aria_label:icon,title:icon});
        }
        if (!checks) root.span('Select widgets or icons in Samples');
        const source = app.src.prepareSource(fragment);
        app.src.renderer.validateCandidate(source,{replacingNode:target});
        target.setValue(source);
    }
    resetState(node) {
        const state = node.getRelativeData('.state');
        node.setRelativeData('.states.'+state,new Bag(initialStates[state]));
    }
    selectWidget(node,{path}) {
        const item = path && widgetLibrary.getNode(path);
        if (!item || !item.attr.widget) return;
        node.setRelativeData('.widgetCaption',item.attr.caption);
        node.setRelativeData('.widget',item.attr.widget);
    }
    editorMode({dark}) { return dark ? 'dark' : 'light'; }
    statusIcon({status}) {
        if (!status || status==='Opened') return '';
        if (status==='Saving draft…') return 'clock';
        if (status==='Draft saved') return 'edit';
        if (status==='Saved locally') return 'confirm';
        return 'warning';
    }
    variant({choice}) { return choice || null; }
    applyValue(node) { this.changeWidget(node,node.getRelativeData('.customValue')?.trim() ?? ''); }
    removeValue(node) { this.changeWidget(node,null); }
    changeWidget(node,value) {
        const widget = node.getRelativeData('.widget');
        const scopes = node.getRelativeData('.noVariants') || node.getRelativeData('.allVariants') ?
            ['all'] : (node.getRelativeData('.customVariants') || '').split(',').filter(Boolean);
        try {
            const custom = node.getRelativeData('.recipe.widgets').asDict(false,false,true);
            const name = node.getRelativeData('.variable');
            if (value!==null && !CSS.supports(name,value)) throw Error('Check the CSS value');
            node.setRelativeData('.recipe.widgets',new Bag(updateWidgets(widgets,custom,widget,scopes,name,value)));
            node.setRelativeData('.widgetError','');
        } catch (error) { node.setRelativeData('.widgetError',error.message); }
    }
    widgetList(node,{custom}) {
        const rows = widgetRules(widgets,custom.asDict(false,false,true));
        node.setRelativeData('.widgetCss',rows.map(row=>':where(.td-viewport, .td-states) '+row.css).join('\n'));
        const target = node.parentNode.staticValue.getNode('customList');
        const builder = node.builder;
        const fragment = new builder.source.constructor(null,builder);
        const host = builder.wrapSource(fragment);
        for (const [index,{widget,scope,name,value}] of rows.entries()) {
            host.button(widget+' · '+scope,{variant:'quiet',action:'studio.editValue',node_label:'rule'+index});
            host.small(name+' = '+value);
        }
        if (!rows.length) host.small('No customizations yet');
        target.setValue(app.src.prepareSource(fragment));
    }
    editValue(node) {
        const rules = widgetRules(widgets,node.getRelativeData('.recipe.widgets').asDict(false,false,true));
        const {widget,scope,name,value} = rules[Number(node.label.slice(4))];
        const path = data.widgets.find(item=>item.name===widget).collection;
        const prefix = path==='systools'?'system':path==='catalog'?'pages':'standard.'+path;
        node.setRelativeData('.widgetPath',prefix+'.'+widget);
        node.setRelativeData('.variable',name);
        node.setRelativeData('.customValue',value);
        node.setRelativeData('.allVariants',scope==='all');
        node.setRelativeData('.customVariants',scope==='all'?'':scope);
        node.setRelativeData('.variantChoice',scope==='all'?'':scope);
    }
    variantOptions(node,{widget}) {
        const component = widgets.get(widget);
        node.setRelativeData('.variableChoices',component?widgetVariables(component).join(','):'');
        node.setRelativeData('.variable',null);
        node.setRelativeData('.customValue','');
        node.setRelativeData('.allVariants',true);
        node.setRelativeData('.variantNames',component?.variants?.map(v=>v.name).join(',') ?? '');
        node.setRelativeData('.customVariants','');
        node.setRelativeData('.widgetError','');
        const variants = widgets.get(widget)?.variants;
        const target = node.parentNode.staticValue.getNode('variants');
        const builder = node.builder;
        const fragment = new builder.source.constructor(null,builder);
        node.setRelativeData('.variantChoice','');
        node.setRelativeData('.noVariants',!variants?.length);
        if (variants?.length) {
            const label = builder.wrapSource(fragment).html_label('Variant',{display:'flex',gap:'.5rem',align_items:'center'});
            const select = label.select({value:'^.variantChoice',aria_label:'Variant'});
            select.option('Default',{value:''});
            for (const {name} of variants) select.option(name,{value:name});
        }
        const source = app.src.prepareSource(fragment);
        app.src.renderer.validateCandidate(source,{replacingNode:target});
        target.setValue(source);
    }
    widgetPreview(node,{widget,mode}) {
        const target = node.parentNode.staticValue.getNode('widget');
        const builder = node.builder;
        const fragment = new builder.source.constructor(null,builder);
        const component = widgets.get(widget);
        if (component) {
            const tabs = builder.wrapSource(fragment).tabContainer({
                datapath:'.widgets.'+mode+'.'+widget, height:'100%', tabMode:'underline',
                selectedPage:'^.activeExample',default_selectedPage:'example0'
            });
            component.examples.forEach((example,index)=>{
                const pageName = 'example'+index;
                const page = tabs.contentPane({title:example.title,pageName,height:'100%',overflow:'auto'});
                const host = page.div({datapath:'.'+pageName,class:'td-example'});
                example.build(host);
                for (const child of host.value.getNodes()) {
                    // Both schemes share the selector while example data stays local.
                    if (component.variants?.length && child.attr._meta?.render_tag===component.tag) {
                        child.setAttr({variant:'^designer.previewVariant'});
                    }
                    if (child.attr.height && !['dialog','floatingPane'].includes(child.attr.tag)) {
                        child.setAttr({'data-example-fill':'',height:'100%',flex:'1 1 0%',min_height:0});
                    }
                }
            });
        }
        const source = app.src.prepareSource(fragment);
        app.src.renderer.validateCandidate(source,{replacingNode:target});
        target.setValue(source);
    }
    previewAction(node,{message}) { node.setRelativeData('.feedback',message); }
    help(node) { node.setRelativeData('.helpOpen',true); }
    css(node) { exportCss(node); }
    themeOptions(node,{saved,themeId,mode}) {
        const target = node.parentNode.staticValue.getNode('heading.identity.title.selector.themes.options');
        const builder = node.builder;
        const fragment = new builder.source.constructor(null,builder);
        const menu = builder.wrapSource(fragment);
        const themes = saved.getNodes();
        for (const theme of themes) {
            const caption = theme.getValue().getItem('name')+(theme.label.startsWith('draft_')?' · Draft':'');
            const palette = theme.getValue().getItem('palette').asDict(false,false,true);
            const variant = palette.style.branded ? 'default' : palette.style.defaults.palette;
            const source = variant==='default' ? palette : {primary:antPalettes[variant].seed};
            const [a,b,c] = accents.map(key=>generate(source[key] ?? source.primary,
                {theme:mode==='dark'?'dark':'default'})[5]);
            menu.menuline({node_label:theme.label,caption,checked:theme.label===themeId,action:'studio.open',
                class:'td-choice',style:'--td-stripes:linear-gradient(100deg,'+a+' 0 34%,'+b+' 34% 67%,'+c+' 67%)'});
        }
        if (themes.length) menu.menuline('-');
        menu.menuline({caption:'New theme',icon:'new',action:'studio.create'});
        const source = app.src.prepareSource(fragment);
        app.src.renderer.validateCandidate(source,{replacingNode:target});
        target.setValue(source);
    }
    open(node) {
        const selected = node.label;
        if (!selected || selected===node.getRelativeData('.id')) return;
        const saved = node.getRelativeData('.saved').getItem(selected);
        // Changing the selection rebuilds the entries. Keep the menu as the binding context.
        draft(node.parentNode,selected,saved.getItem('name'),saved.getItem('palette').asDict(false,false,true),saved.getItem('states').asDict(false,false,true));
    }
    create(node) {
        node.setRelativeData('.tab','palette');
        draft(node.parentNode,null,'',defaults,initialStates);
    }
    duplicate(node) {
        draft(node,null,node.getRelativeData('.name')+' copy',node.getRelativeData('.recipe').asDict(false,false,true),revision(node).states);
        persist(node);
    }
    async save(node) {
        if (!node.getRelativeData('.name')) { node.setRelativeData('.nameError','Enter a theme name'); return; }
        if (node.getRelativeData('.nameError')) return;
        node.setRelativeData('.busy',true);
        try { await persist(node,true); }
        finally { node.setRelativeData('.busy',false); }
    }
}

const app = new Gramlot({document,transport:false,siteIcons:{names:data.icons},collections:[...bundledCollections,typst,barcodes]});
const widgets = new Map(data.widgets.map(({collection,name})=>
    [name,app.getCollection(collection).components.find(component=>component.name===name)]));
const sampleLibrary = new Bag();
sampleLibrary.setItem('widgets',new Bag(),{caption:'Widgets'});
sampleLibrary.setItem('icons',new Bag(),{caption:'Phosphor icons'});
for (const icon of data.icons) sampleLibrary.setItem('icons.'+icon,null,{caption:icon,icon});
// Keep intrinsic controls centered while panels and field examples fill the column.
const compactSamples = new Set(['button','dropDownButton','toggleButton','checkbox','checkBoxText',
    'colorpicker','dateCalendar','knob','radioButton','radioButtonText','starRating','verticalSlider',
    'dialog','floatingPane','terminal']);
const widgetLibrary = new Bag();
widgetLibrary.setItem('overview',null,{caption:'Overview',widget:'overview'});
const standard = new Bag(), system = new Bag(), pages = new Bag();
widgetLibrary.setItem('standard',standard,{caption:'Standard widgets'});
widgetLibrary.setItem('system',system,{caption:'System tools'});
widgetLibrary.setItem('pages',pages,{caption:'Pages'});
for (const {collection,name} of data.widgets.sort((a,b)=>
    a.collection.localeCompare(b.collection)||a.name.localeCompare(b.name))) {
    const item = {caption:name,widget:name};
    if (name==='gramlotCatalog') pages.setItem(name,null,item);
    else if (collection==='systools') system.setItem(name,null,item);
    else {
        if (!standard.getItem(collection)) standard.setItem(collection,new Bag(),{caption:collection});
        sampleLibrary.setItem('widgets.'+collection+'.'+name,null,item);
        standard.setItem(collection+'.'+name,null,item);
    }
}
app.src.logicRegistry.register(ThemeLogic,{group:'studio',resource:'studio:theme'});
const saved = new Bag();
let status = '';
try {
    for (const {id,name,recipe,draft} of await listThemes()) {
        const {palette} = recipe;
        if (palette.algorithm!=='ant') continue;
        saved.setItem(draft?draftKey(id):id,themeRecord(name,recipe));
    }
} catch (error) { status = 'Storage unavailable · '+error.message; }
const active = sessionStorage.getItem('studio.theme');
const current = active && Bag.fromTytx(active).asDict(false,false,true);
const session = current?.recipe.algorithm==='ant' ? current : null;
if (session) session.recipe.style = savedStyle(session.recipe.style);
const initial = saved.getNodes()[0];
// Keep the user's session and initial selection. Local saves take precedence.
for (const [name,{base,branded,palette,defaults,icons,states}] of Object.entries(showcaseThemes)) {
    const key = 'showcase_'+name;
    if (saved.getNode(key)) continue;
    const style = baseStyle(base);
    Object.assign(style.defaults,defaults);
    style.branded = branded;
    saved.setItem(key,themeRecord(name,{palette:{...palette,samples:defaultSamples},style,icons,states}));
}
const id = session ? session.id : initial?.label ?? null;
const mode = session?.mode ?? (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
app.data.setItem('designer',new Bag({
    sampleName:'Studio workspace',sampleNotify:true,samplePriority:'Normal',
    baseChoices:[...bases.keys()].join(','),paletteChoices:bases.get('Standard').palettes.join(','),
    variableChoices:'',variantNames:'',customVariants:'',allVariants:true,
    iconChecked:'',iconRows:new Bag(),iconRows_meta:new Bag(),iconState:'normal',
    command:'save',replacement:'@inherit',iconChoices:data.icons.join(','),
    replacementChoices:'@inherit:Use default,@omit:Hide icon,'+data.icons.join(','),
    id,name:session?.name ?? initial?.getValue().getItem('name') ?? 'Ocean',
    recipe:new Bag({...iconDefaults(),widgets:{},style:baseStyle('Standard'),samples:defaultSamples,...(session?.recipe ?? initial?.getValue().getItem('palette').asDict(false,false,true) ?? defaults)}),
    state:'hover',layerActive:true,states:new Bag(session?.states ?? (session?initialStates:initial?.getValue().getItem('states').asDict(false,false,true) ?? initialStates)),
    editName:session?.name ?? initial?.getValue().getItem('name') ?? 'Ocean',nameError:'',
    locked:true,lockIcon:'lock',lockLabel:'Unlock theme colors',
    saved,busy:false,status,helpOpen:false,
    docked:new Bag({light:true,dark:true}),overview:true,widget:'overview',widgetPath:'overview',widgetCaption:'Overview',widgetSearch:'',widgetLibrary,sampleLibrary,sampleSearch:'',showWidget:false,
    mode,dark:mode==='dark',compare:true,view:'accents',colorSearch:'',tab:'palette',device:'desktop',screen:'large',
    roleSteps:new Bag(Object.fromEntries(modes.map(mode=>[mode,Object.assign({},
        ...accents.map(key=>accentSteps(key,mode==='dark')))]))),
    generated:new Bag(),accents:new Bag(),roles:new Bag()
}));
app.src.startSource(data.wire);
export {app};
