import {defineModel} from '@asqueel/asqueel-js';
import {migrateSQLite} from '@asqueel/asqueel-js/sqlite';
import {Bag} from '@genrojs/bag';

const model = defineModel(root=>{
    const pkg = root.db({name:'themes',implementation:'sqlite'}).packages()
        .package({name:'studio',sqlschema:'main',sqlprefix:false});
    for (const name of ['theme','theme_draft']) {
        const table = pkg.table({name,pkey:'id'});
        table.column({name:'id',dtype:'T'});
        table.column({name:'name',dtype:'T',notnull:true});
        table.column({name:'recipe',dtype:'T',notnull:true});
    }
    const examples = pkg.table({name:'example',pkey:'id'});
    examples.column({name:'id',dtype:'T'});
    examples.column({name:'tag',dtype:'T',notnull:true});
    examples.column({name:'definition',dtype:'T',notnull:true});
});

export async function themeStore(adapter) {
    await migrateSQLite(adapter,model.toMigration());
    const db = model.queries(adapter);
    return {
        async listExamples() {
            return db.table('studio.example').query({columns:'$id,$tag,$definition',order_by:'$id'}).fetch();
        },
        async saveExample({id,tag,definition}) {
            if (![id,tag,definition].every(v=>typeof v==='string' && v.trim())) throw Error('Incomplete example');
            await db.transaction(async tx=>{
                const table = tx.table('studio.example');
                const rows = await table.query({columns:'$tag',where:'$id=:id',sqlparams:{id}}).fetch();
                if (rows.length) {
                    if (rows[0].tag!==tag) throw Error('Example belongs to another component');
                    await table.update({definition},{pkey:id});
                } else await table.insert({id,tag,definition});
            });
        },
        async listThemes() {
            const items = [];
            for (const table of ['studio.theme','studio.theme_draft']) {
                const rows = await db.table(table).query({
                    columns:'$id,$name,$recipe',order_by:'$name,$id'
                }).fetch();
                for (const {id,name,recipe} of rows) {
                    const item = {id,name,recipe:Bag.fromTytx(recipe).asDict(false,false,true)};
                    if (table==='studio.theme_draft') item.draft = true;
                    items.push(item);
                }
            }
            return items;
        },
        async saveTheme({id,name,recipe,draft=false}) {
            if (typeof id!=='string' || !id.trim()) throw Error('A theme ID is required');
            if (typeof name!=='string' || !name.trim()) throw Error('A theme name is required');
            if (!recipe || Object.getPrototypeOf(recipe)!==Object.prototype) throw Error('Expected a theme recipe');
            const fields = {name,recipe:new Bag(recipe).toTytx()};
            await db.transaction(async tx=>{
                const table = tx.table(draft?'studio.theme_draft':'studio.theme');
                const rows = await table.query({columns:'$id',where:'$id=:id',sqlparams:{id}}).fetch();
                if (rows.length) await table.update(fields,{pkey:id});
                else await table.insert({id,...fields});
                if (!draft) await tx.table('studio.theme_draft').delete(id);
            });
            return draft ? {id,name,recipe,draft} : {id,name,recipe};
        }
    };
}
