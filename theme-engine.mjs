import {antColors,paletteStylesheet,surfaceVariables} from './core/js/src/ant-palette.js';

// Base aliases otherwise inherit the result computed at :root, even inside a
// preview with its own palette. Rebind palette, shape and font dependencies for each local preview.
// The two bare :root blocks belong to the packaged Base stylesheet. Scoped
// widget rules (including the graphite toolbar) must stay on their selectors.
export function previewAliases(baseCss) {
    const declarations = new Map();
    for (const [,body] of baseCss.matchAll(/^\s*:root\s*\{([^{}]*)\}/gm)) {
        for (const [,key,value] of body.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)) {
            declarations.set(key,value.trim());
        }
    }
    const aliases = new Set();
    let before;
    do {
        before = aliases.size;
        for (const [key,value] of declarations) {
            for (const [,target] of value.matchAll(/var\((--[\w-]+)/g)) {
                if (/^--gramlot-(color-|sys-shape-corner-|font-scale$|sys-typescale-)/.test(target) || aliases.has(target)) {
                    aliases.add(key);
                    break;
                }
            }
        }
    } while (aliases.size!==before);
    return [...aliases].map(key=>key+':'+declarations.get(key)+';').join('');
}

export function generateTheme(generate,recipe,aliases,opacity) {
    const result = {}, tokens = {};
    for (const mode of ['light','dark']) {
        const variables = antColors(generate,recipe,mode==='dark',recipe[mode],opacity);
        tokens[mode] = variables;
        const colors = {};
        let style = 'color-scheme:'+mode+';background-color:var(--gramlot-background);color:var(--gramlot-ink);';
        for (const [key,color] of Object.entries(variables)) {
            colors[key.slice('--gramlot-color-'.length)] = color;
            style += key+':'+color+';';
        }
        for (const [name,value] of Object.entries(surfaceVariables(variables,recipe,mode))) {
            variables[name] = value;
            style += name+':'+value+';';
        }
        result[mode] = {colors,style:style+aliases};
    }
    result.css = paletteStylesheet(tokens.light,tokens.dark);
    return result;
}
