import {openBrowserSQLite} from '@asqueel/asqueel-js/adapters/browser';
import {migrateSQLite} from '@asqueel/asqueel-js/sqlite';
import {model,replaceIndex,studioIndex} from './studio-index.mjs';

// Call only in a dedicated Worker. Serialize the entire session across tabs,
// including migration, index replacement and close.
export function withBrowserIndex(project,work) {
    if (typeof project!=='string' || !project.trim()) throw Error('A project identifier is required');
    const name = 'gramlot-studio:'+project;
    return navigator.locks.request(name,async ()=>{
        const adapter = await openBrowserSQLite(name);
        try {
            await migrateSQLite(adapter,model.toMigration());
            return await work({...studioIndex(adapter),replace:snapshot=>replaceIndex(adapter,snapshot)});
        } finally {
            await adapter.close();
        }
    });
}
