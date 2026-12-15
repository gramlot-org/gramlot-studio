import {defineModel} from '@asqueel/asqueel-js';
import {insertRows} from './rows.mjs';

// The same projection is queried on the Node archive and in the browser.
// Source offsets, implementation, docs and examples stay in the archive.
export const model = defineModel(root=>{
    const pkg = root.db({name:'studio',implementation:'sqlite'}).packages()
        .package({name:'studio',sqlschema:'main',sqlprefix:false});
    const component = pkg.table({name:'component',pkey:'tag'});
    component.column({name:'tag',dtype:'T'});
    component.column({name:'collection',dtype:'T',notnull:true});
    component.column({name:'name',dtype:'T',notnull:true});
    const origin = pkg.table({name:'parameter_origin',pkey:'key'});
    origin.column({name:'tag',dtype:'T'}).relation({related_column:'studio.component.tag',foreign_key:true});
    origin.column({name:'scope',dtype:'T'});
    origin.column({name:'name',dtype:'T'});
    origin.column({name:'kind',dtype:'T',notnull:true});
    origin.column({name:'owner',dtype:'T'});
    origin.column({name:'node_id',dtype:'I'});
    origin.composites().compositeColumn({name:'key',columns:'tag,scope,name'});
});

const componentFields = ['tag','collection','name'];
const originFields = ['tag','scope','name','kind','owner','node_id'];
const columns = fields=>fields.map(k=>'$'+k).join(',');

export function studioIndex(adapter) {
    const db = model.queries(adapter);
    const components = db.table('studio.component');
    const origins = db.table('studio.parameter_origin');
    function parameters(filter={}) {
        return origins.query({columns:columns(originFields),order_by:'$tag,$scope,$name',...filter}).fetch();
    }
    return {
        async snapshot() {
            const rows = await components.query({columns:columns(componentFields),order_by:'$tag'}).fetch();
            return {components:rows,origins:await parameters()};
        },
        forComponent(tag) {
            return parameters({where:'$tag=:tag',sqlparams:{tag}});
        },
        async impact(tag,scope,name) {
            const [source] = await parameters({where:'$tag=:tag AND $scope=:scope AND $name=:name',
                sqlparams:{tag,scope,name}});
            if (source?.node_id==null) return [];
            return parameters({where:'$node_id=:id',sqlparams:{id:source.node_id}});
        }
    };
}

// Browser projection only. Never replace tables in the source archive.
export async function replaceIndex(adapter,{components,origins}) {
    const values = (rows,fields)=>rows.map(row=>fields.map(k=>row[k]));
    await adapter.execute('BEGIN IMMEDIATE');
    try {
        await adapter.execute('DELETE FROM parameter_origin');
        await adapter.execute('DELETE FROM component');
        await insertRows(adapter,'component',values(components,componentFields));
        await insertRows(adapter,'parameter_origin',values(origins,originFields));
        await adapter.execute('COMMIT');
    } catch (error) {
        await adapter.execute('ROLLBACK');
        throw error;
    }
}
