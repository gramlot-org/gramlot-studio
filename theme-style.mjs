import {baseThemes,catalogue,adjustments,styleSheet} from './core/js/src/application-style.js';
import {appearanceStyles,paletteStyles,themeTokens} from './core/js/src/index-page-styles.js';
import {densityStyles} from './core/js/src/density.js';
import {stylingStyles} from './core/js/src/styling.js';

export const bases = baseThemes();
export function baseStyle(base) {
    const {values,ranges} = bases.get(base);
    const defaults = Object.fromEntries(Object.entries(adjustments).map(([name,key])=>[name,values[key]]));
    const min = {}, max = {};
    for (const [key,limits] of Object.entries(ranges)) [min[key],max[key]] = limits;
    return {base,family:"default",weight:0,headingScale:0,labelScale:0,branded:false,defaults,min,max,icons:{},surface:"flat",gloss:0,bevel:0,light:{x:-.75,y:.75}};
}

export function applicationStyle(style,css) {
    const defaults = {...style.defaults};
    if (style.branded) delete defaults.palette;
    return {...style,defaults,css};
}

// Use the same defaults, limits and CSS generators as the application frame.
export function styleOutput(style) {
    const theme = catalogue({Preview:applicationStyle(style,'')}).get('Preview');
    const values = {...theme.values,themeName:'base'};
    const root = '/resources/themes/';
    const sheet = appearanceStyles[values.appearance] + paletteStyles[values.palette] +
        densityStyles[values.density] + stylingStyles(values,root) + styleSheet(theme,values,root);
    // Source inline styles accept declarations only. Keep comments in the exported sheet.
    const inline = sheet.replace(/\/\*[\s\S]*?\*\//g,'');
    const declarations = [...inline.matchAll(/:root\s*\{([^{}]*)\}/g)].map(match=>match[1]).join(';');
    return {sheet,declarations};
}

// Keep light and shade inside the existing button and toolbar bounds.
export function surfaceVariables({surface,bevel,gloss,light}) {
    if (surface==='flat' || !bevel) return '';
    const depth = bevel/100;
    const shine = gloss/100;
    const number = value=>Number(value.toFixed(3));
    function shadow(direction) {
        const sign = surface==='concave' ? -direction : direction;
        const x = -sign*light.x, y = sign*light.y;
        const layers = [];
        function layer(offset,blur,alpha,white) {
            const color = white ? '255,255,255' : '0,0,0';
            layers.push('inset '+number(x*offset)+'px '+number(y*offset)+'px '+number(blur)+'px rgba('+color+','+number(alpha)+')');
        }
        if (shine) {
            layer(1.1,.6,shine*depth*.85,true);
            layer(4,3,shine*depth*.5,true);
        }
        if (surface==='bevel') {
            layer(1+depth,1,depth*.65,true);
            layer(-1-depth,1,depth*.65,false);
        } else {
            // A broad falloff across the face and a tighter rim model a curved surface.
            layer(1.2,1.8,depth*.38,true);
            layer(-1.2,1.8,depth*.38,false);
            layer(8,10,depth*.54,true);
            layer(-8,10,depth*.56,false);
        }
        return layers.join(',');
    }
    return '--gramlot-button-bevel:'+shadow(1)+';--gramlot-button-pressed-bevel:'+shadow(-1)+
        ';--gramlot-toolbar-bevel:'+shadow(1)+';';
}

const families = new Map([['default',''],['system','system-ui,sans-serif'],
    ['serif','Georgia,serif'],['mono','"Roboto Mono",monospace']]);

export function typeVariables({family,weight,headingScale,labelScale}) {
    if (!families.has(family) || ![weight,headingScale,labelScale].every(n=>Number.isInteger(n)&&Math.abs(n)<=4))
        throw new TypeError('Invalid type settings');
    const rules = [];
    const font = families.get(family);
    if (font) rules.push('--gramlot-font-ui:'+font);
    for (const [,role,group,field,value] of themeTokens.matchAll(/(--gramlot-sys-typescale-(?:emphasized-)?(body|label|title|headline|display)-(?:large|medium|small)-(weight|font|size|line-height)):\s*([^;]+);/g)) {
        if (field==='font' && font) rules.push(role+':'+font);
        if (field==='weight' && weight) rules.push(role+':'+Math.min(900,Number(value)+50*weight));
        const step = group==='label'?labelScale:group==='body'?0:headingScale;
        if (step && (field==='size'||field==='line-height')) rules.push(role+':calc('+value+' * '+(1+step/12)+')');
    }
    return rules.length ? rules.join(';')+';' : '';
}
