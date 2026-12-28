import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {openNodeSQLite} from '@asqueel/asqueel-js/adapters/node';
import {themeStore} from '../theme-store.mjs';

const require = createRequire(import.meta.url);
const js = createRequire(require.resolve('@asqueel/asqueel-js/adapters/node'));
const compiler = js.resolve('@asqueel/asqueel-compiler');
for (const [name, expected] of [['asqueel-js','0.12.1'], ['asqueel-compiler','0.1.2']]) {
    const path = new URL('../node_modules/@asqueel/'+name+'/package.json', import.meta.url);
    const {version} = JSON.parse(readFileSync(path));
    console.log(name, version);
    assert.equal(version, expected);
}
const adapter = openNodeSQLite(process.argv[2]);
try {
    const store = await themeStore(adapter);
    const theme = {id:'sample',name:'Ocean',recipe:{primary:'#334455'}};
    await store.saveTheme(theme);
    const draft = {...theme,name:'Draft',draft:true};
    await store.saveTheme(draft);
    assert.deepEqual(await store.listThemes(), [theme,draft]);
    assert.ok(require.cache[compiler], 'Asqueel must load the installed native compiler');
    console.log('Loaded',compiler);
} finally {
    await adapter.close();
}
