import * as vscode from 'vscode';
import { SchemaService, TableDef, ColumnDef, ProgObjectDef } from './schemaService';
import { ConnectionManager, SqlProfile } from './connectionManager';
import { SqlService } from './sqlService';

export class SchemaExplorerProvider implements vscode.TreeDataProvider<SchemaItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<SchemaItem | undefined | null | void> = new vscode.EventEmitter<SchemaItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<SchemaItem | undefined | null | void> = this._onDidChangeTreeData.event;

    private _outputChannel?: vscode.OutputChannel;

    constructor(private context: vscode.ExtensionContext, outputChannel?: vscode.OutputChannel) {
        this._outputChannel = outputChannel;
    }

    refresh(): void {
        if (this._outputChannel) {
            this._outputChannel.appendLine('SchemaExplorerProvider: refresh() requested.');
        }
        this._onDidChangeTreeData.fire(undefined);
    }

    getTreeItem(element: SchemaItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: SchemaItem): Promise<SchemaItem[]> {
        if (this._outputChannel) {
            this._outputChannel.appendLine(`SchemaExplorerProvider: getChildren() called (element: ${element ? element.label : 'root'}, type: ${element ? element.type : 'N/A'})`);
        }

        if (!element) {
            // Root Level: List of all Profiles
            const profiles = ConnectionManager.getProfiles(this.context);
            if (profiles.length === 0) {
                return [new SchemaItem('No profiles found. Create one in the Connection tab.', vscode.TreeItemCollapsibleState.None, 'info')];
            }
            return profiles.map(p => new SchemaItem(p.name, vscode.TreeItemCollapsibleState.Collapsed, 'profile', p));
        }

        if (element.type === 'profile' && element.profile) {
            // Profile Level: List of databases
            const profile = element.profile;
            let databases = SchemaService.getCachedDatabases(profile.id);

            if (!databases) {
                try {
                    const secretPayload = await ConnectionManager.getSecretForProfile(this.context, profile.id);
                    const service = new SqlService(profile, secretPayload);
                    databases = await service.getDatabases(this._outputChannel || vscode.window.createOutputChannel('Temp'));
                    SchemaService.setCachedDatabases(profile.id, databases);
                } catch (err: any) {
                    return [new SchemaItem(`Error loading databases: ${err.message}`, vscode.TreeItemCollapsibleState.None, 'info')];
                }
            }

            if (!databases || databases.length === 0) {
                return [new SchemaItem('No databases found', vscode.TreeItemCollapsibleState.None, 'info')];
            }

            return databases.map(db => new SchemaItem(db, vscode.TreeItemCollapsibleState.Collapsed, 'database', profile, db));
        }

        if (element.type === 'database' && element.profile && element.databaseName) {
            // Database Level: Folders for Tables, Views, etc.
            return [
                new SchemaItem('Tables', vscode.TreeItemCollapsibleState.Collapsed, 'folder', element.profile, element.databaseName, 'tables'),
                new SchemaItem('Views', vscode.TreeItemCollapsibleState.Collapsed, 'folder', element.profile, element.databaseName, 'views'),
                new SchemaItem('Programmability', vscode.TreeItemCollapsibleState.Collapsed, 'folder', element.profile, element.databaseName, 'procedures')
            ];
        }

        if (element.type === 'folder' && element.profile && element.databaseName) {
            const profile = element.profile;
            const dbName = element.databaseName;

            if (element.folderType === 'tables') {
                // Folder Level: List of tables inside this database
                let tables = SchemaService.getCachedTables(profile.id, dbName);

                if (!tables) {
                    try {
                        const secretPayload = await ConnectionManager.getSecretForProfile(this.context, profile.id);
                        const service = new SqlService(profile, secretPayload, dbName);
                        const sql = `
                            SELECT t.name AS TableName, c.name AS ColumnName 
                            FROM sys.tables t 
                            INNER JOIN sys.columns c ON t.object_id = c.object_id
                            ORDER BY t.name, c.name
                        `;
                        const data = await service.executeSql(sql, this._outputChannel || vscode.window.createOutputChannel('Temp'));
                        const newMap = new Map<string, TableDef>();

                        for (const row of data) {
                            const tableName = row['TableName'];
                            const colName = row['ColumnName'];
                            
                            if (!newMap.has(tableName)) {
                                newMap.set(tableName, { name: tableName, columns: [] });
                            }
                            
                            newMap.get(tableName)?.columns.push({ name: colName });
                        }

                        tables = Array.from(newMap.values());
                        SchemaService.setCachedTables(profile.id, dbName, tables);
                    } catch (err: any) {
                        return [new SchemaItem(`Error loading tables: ${err.message}`, vscode.TreeItemCollapsibleState.None, 'info')];
                    }
                }

                if (!tables || tables.length === 0) {
                    return [new SchemaItem('No tables found', vscode.TreeItemCollapsibleState.None, 'info')];
                }

                return tables.map(t => new SchemaItem(t.name, vscode.TreeItemCollapsibleState.Collapsed, 'table', profile, dbName, undefined, t));
            } else if (element.folderType === 'views') {
                // Folder Level: List of views inside this database
                let views = SchemaService.getCachedViews(profile.id, dbName);

                if (!views) {
                    try {
                        const secretPayload = await ConnectionManager.getSecretForProfile(this.context, profile.id);
                        const service = new SqlService(profile, secretPayload, dbName);
                        const sql = `
                            SELECT v.name AS ViewName, c.name AS ColumnName 
                            FROM sys.views v 
                            INNER JOIN sys.columns c ON v.object_id = c.object_id
                            ORDER BY v.name, c.name
                        `;
                        const data = await service.executeSql(sql, this._outputChannel || vscode.window.createOutputChannel('Temp'));
                        const newMap = new Map<string, TableDef>();

                        for (const row of data) {
                            const viewName = row['ViewName'];
                            const colName = row['ColumnName'];
                            
                            if (!newMap.has(viewName)) {
                                newMap.set(viewName, { name: viewName, columns: [] });
                            }
                            
                            newMap.get(viewName)?.columns.push({ name: colName });
                        }

                        views = Array.from(newMap.values());
                        SchemaService.setCachedViews(profile.id, dbName, views);
                    } catch (err: any) {
                        return [new SchemaItem(`Error loading views: ${err.message}`, vscode.TreeItemCollapsibleState.None, 'info')];
                    }
                }

                if (!views || views.length === 0) {
                    return [new SchemaItem('No views found', vscode.TreeItemCollapsibleState.None, 'info')];
                }

                return views.map(v => new SchemaItem(v.name, vscode.TreeItemCollapsibleState.Collapsed, 'view', profile, dbName, undefined, v));
            } else if (element.folderType === 'procedures') {
                // Folder Level: List of procedures/functions inside this database
                let objects = SchemaService.getCachedProgrammability(profile.id, dbName);

                if (!objects) {
                    try {
                        const secretPayload = await ConnectionManager.getSecretForProfile(this.context, profile.id);
                        const service = new SqlService(profile, secretPayload, dbName);
                        const sql = `
                            SELECT name, type 
                            FROM sys.objects 
                            WHERE type IN ('P', 'FN', 'TF', 'IF') 
                            ORDER BY name ASC
                        `;
                        const data = await service.executeSql(sql, this._outputChannel || vscode.window.createOutputChannel('Temp'));
                        
                        objects = data.map(row => {
                            const rawType = row['type']?.trim();
                            const type = rawType === 'P' ? 'procedure' : 'function';
                            return {
                                name: row['name'],
                                type: type as 'procedure' | 'function'
                            };
                        });
                        SchemaService.setCachedProgrammability(profile.id, dbName, objects);
                    } catch (err: any) {
                        return [new SchemaItem(`Error loading programmability: ${err.message}`, vscode.TreeItemCollapsibleState.None, 'info')];
                    }
                }

                if (!objects || objects.length === 0) {
                    return [new SchemaItem('No programmability objects found', vscode.TreeItemCollapsibleState.None, 'info')];
                }

                return objects.map(obj => new SchemaItem(obj.name, vscode.TreeItemCollapsibleState.None, obj.type, profile, dbName, undefined, undefined, undefined, obj));
            }
        }

        if ((element.type === 'table' || element.type === 'view') && element.tableDef) {
            // Table/View Level: List of columns
            return element.tableDef.columns.map(c => 
                new SchemaItem(c.name, vscode.TreeItemCollapsibleState.None, 'column', undefined, undefined, undefined, undefined, c)
            );
        }

        return [];
    }
}

export class SchemaItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly type: 'profile' | 'database' | 'folder' | 'table' | 'column' | 'info' | 'view' | 'procedure' | 'function',
        public readonly profile?: SqlProfile,
        public readonly databaseName?: string,
        public readonly folderType?: 'tables' | 'views' | 'procedures',
        public readonly tableDef?: TableDef,
        public readonly colDef?: ColumnDef,
        public readonly progDef?: ProgObjectDef
    ) {
        super(label, collapsibleState);
        this.tooltip = `${this.label}`;
        
        if (this.type === 'profile') {
            this.iconPath = new vscode.ThemeIcon('server');
            this.contextValue = 'profileNode';
        } else if (this.type === 'database') {
            this.iconPath = new vscode.ThemeIcon('database');
            this.contextValue = 'databaseNode';
        } else if (this.type === 'folder') {
            this.iconPath = new vscode.ThemeIcon('folder');
            this.contextValue = 'folderNode';
        } else if (this.type === 'table') {
            this.iconPath = new vscode.ThemeIcon('table');
            this.contextValue = 'tableNode';
        } else if (this.type === 'column') {
            this.iconPath = new vscode.ThemeIcon('symbol-field');
            this.contextValue = 'columnNode';
        } else if (this.type === 'info') {
            this.iconPath = new vscode.ThemeIcon('info');
            this.contextValue = 'infoNode';
        } else if (this.type === 'view') {
            this.iconPath = new vscode.ThemeIcon('eye');
            this.contextValue = 'viewNode';
        } else if (this.type === 'procedure') {
            this.iconPath = new vscode.ThemeIcon('symbol-method');
            this.contextValue = 'procedureNode';
        } else if (this.type === 'function') {
            this.iconPath = new vscode.ThemeIcon('symbol-function');
            this.contextValue = 'functionNode';
        }
    }
}
