import inventory from './core/js/src/components/catalog-widget-styles.json' with {type:'json'};

export function widgetVariables(component) {
    return inventory[component.tag].names.filter(name=>name.startsWith('--gramlot-'));
}

// Only registered tags, declared variants and public properties can become selectors or declarations.
function rule(component,scope,name,value) {
    if (!component || !widgetVariables(component).includes(name)) throw Error('Choose a widget variable');
    if (scope!=='all' && !component.variants?.some(variant=>variant.name===scope)) throw Error('Unknown variant');
    if (typeof value!=='string' || !value.trim() || /[{};!@<>"'\\]|\/\*|url\s*\(/i.test(value))
        throw Error('Enter one CSS value without a URL or declaration terminator');
    return component.tag+(scope==='all'?'':'[data-variant="'+scope+'"]')+' { '+name+': '+value+'; }';
}

export function widgetRules(widgets,custom) {
    const rows = [];
    for (const [widget,scopes] of Object.entries(custom)) {
        for (const [scope,properties] of Object.entries(scopes)) {
            for (const [name,value] of Object.entries(properties)) {
                rows.push({widget,scope,name,value,css:rule(widgets.get(widget),scope,name,value)});
            }
        }
    }
    return rows;
}

export function updateWidgets(widgets,custom,widget,scopes,name,value) {
    if (!scopes.length) throw Error('Select at least one variant');
    for (const scope of scopes) {
        if (value!==null) {
            rule(widgets.get(widget),scope,name,value);
            custom[widget] ??= {};
            custom[widget][scope] ??= {};
            custom[widget][scope][name] = value;
        } else if (custom[widget]?.[scope]) {
            delete custom[widget][scope][name];
            if (!Object.keys(custom[widget][scope]).length) delete custom[widget][scope];
            if (!Object.keys(custom[widget]).length) delete custom[widget];
        }
    }
    return custom;
}
