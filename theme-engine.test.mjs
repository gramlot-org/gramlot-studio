import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generate} from './core/src/gramlot/collections/catalog/assets/libraries/antColors.js';
import {generateTheme,previewAliases} from './theme-engine.mjs';

const css = readFileSync(new URL('./core/src/gramlot/resources/themes/gramlot-base/theme.css',import.meta.url),'utf8');
const aliases = previewAliases(css);
const theme = overrides=>generateTheme(generate,{primary:'#0090ff',...overrides},aliases);

test('the preview rebinds Base color declarations locally and exports the same Ant role values',()=>{
    const result = theme();
    assert.equal(result.light.colors.primary,'#0090ff');
    assert.equal(result.dark.colors.primary,'#037ddc');
    assert.doesNotMatch(result.css,/--md-/);
    for (const mode of ['light','dark']) {
        const {style,colors} = result[mode];
        assert.ok(style.includes('color-scheme:'+mode+';'));
        for (const [key,color] of Object.entries(colors)) {
            const prefix = '--gramlot-color-';
            assert.ok(style.includes(prefix+key+':'+color+';'),key);
            assert.ok(result.css.includes(prefix+key+': '+color+';'),key);
        }
        assert.ok(style.includes('--gramlot-action:var(--gramlot-color-primary);'));
        assert.ok(style.includes('--gramlot-button-background:var(--gramlot-color-primary-bg);'));
        assert.ok(style.includes('--gramlot-grid-background:var(--gramlot-surface);'));
        assert.ok(style.includes('--gramlot-focus-ring:var(--gramlot-action);'));
        assert.ok(!style.includes('--gramlot-button-height:'));
        assert.ok(!style.includes('--gramlot-action:var(--gramlot-color-text);'));
        assert.doesNotMatch(style,/[{}]/);
    }
    assert.ok(!result.css.includes('--gramlot-button-background:'));
});

test('Ant 6.7.3 primary roles match ANACI and Demetra in both modes',()=>{
    for (const [primary,light,dark] of [
        ['#00663a',['#95a69c','#62997a','#438c65','#298054','#127346','#00663a','#004026'],
                   ['#0e2d1f','#0b3925','#0e2d1f','#0b3925','#126a41','#035a34','#07492d']],
        ['#c39a3c',['#fffdf0','#f5f2e6','#e8deb7','#dbc88a','#cfb161','#c39a3c','#9c7528'],
                   ['#493c20','#635026','#493c20','#635026','#bca159','#a98636','#866b2e']]
    ]) {
        const result = theme({primary});
        for (const [mode,expected] of [['light',light],['dark',dark]]) {
            const colors = result[mode].colors;
            const suffixes=['-bg','-bg-hover','-border','-border-hover','-hover','','-active','-text-hover','-text','-text-active'];
            assert.deepEqual(suffixes.map(key=>colors['primary'+key]),[...expected,...expected.slice(4)]);
            for (let n=1;n<=10;n++) assert.equal(colors['secondary-'+n],colors['primary-'+n]);
        }
    }
});

test('manual colors remain independent and invalid CSS is rejected',()=>{
    const result = theme({secondary:'#ffff00',tertiary:'#22ac66'});
    assert.equal(result.light.colors.secondary,'#ffff00');
    assert.equal(result.light.colors.tertiary,'#22ac66');
    assert.equal(theme({dark:'#ffffff'}).dark.colors.text,'#000000');
    for (const key of ['primary','secondary','tertiary','light','dark']) {
        assert.throws(()=>theme({[key]:'red;display:none'}),TypeError);
    }
});

test('the two backgrounds derive independent surfaces in previews and CSS',()=>{
    const standard = theme();
    const both = theme({light:'#fff4db',dark:'#102030'});
    for (const mode of ['light','dark']) {
        const {colors,style} = both[mode];
        assert.equal(new Set([colors.text,colors['text-secondary'],colors['text-tertiary']]).size,3);
        for (const key of ['bg-layout','bg-base','bg-elevated','border','border-secondary','text-secondary']) {
            assert.notEqual(colors[key],standard[mode].colors[key]);
            assert.ok(both.css.includes('--gramlot-color-'+key+': '+colors[key]+';'));
        }
        assert.ok(style.includes('--gramlot-surface-contrasted:'+colors.fill+';'));
        const other = mode==='light'?'dark':'light';
        const single = theme({[mode]:colors['bg-container']});
        assert.deepEqual(single[other].colors,standard[other].colors);
        assert.ok(single[other].style.includes('--gramlot-surface-muted:initial;'));
    }
});
