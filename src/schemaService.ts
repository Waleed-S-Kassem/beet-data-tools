import * as vscode from 'vscode';
import { SqlService } from './sqlService';
import { SqlProfile, ConnectionManager } from './connectionManager';

export interface ColumnDef {
    name: string;
}

export interface TableDef {
    name: string;
    columns: ColumnDef[];
}

export interface ProgObjectDef {
    name: string;
    type: 'procedure' | 'function';
}

export interface DatabaseSchema {
    tables?: TableDef[];
    views?: TableDef[];
    programmability?: ProgObjectDef[];
}

export interface ProfileSchemaCache {
    databases?: string[];
    dbSchemas: Map<string, DatabaseSchema>; // key: database name
}

export class SchemaService {
    private static _profileCaches: Map<string, ProfileSchemaCache> = new Map();
    private static _isLoaded: boolean = false;
    private static _outputChannel: vscode.OutputChannel;

    public static initialize(channel: vscode.OutputChannel) {
        this._outputChannel = channel;
    }

    public static isLoaded(): boolean {
        return this._isLoaded;
    }

    public static clearCache(): void {
        if (this._outputChannel) {
            this._outputChannel.appendLine('SchemaService: Clearing all schema caches.');
        }
        this._profileCaches.clear();
        this._isLoaded = false;
    }

    public static getCachedDatabases(profileId: string): string[] | undefined {
        return this._profileCaches.get(profileId)?.databases;
    }

    public static setCachedDatabases(profileId: string, databases: string[]): void {
        let cache = this._profileCaches.get(profileId);
        if (!cache) {
            cache = { dbSchemas: new Map() };
            this._profileCaches.set(profileId, cache);
        }
        cache.databases = databases;
        this._isLoaded = true;
    }

    public static getCachedTables(profileId: string, database: string): TableDef[] | undefined {
        return this._profileCaches.get(profileId)?.dbSchemas.get(database)?.tables;
    }

    public static setCachedTables(profileId: string, database: string, tables: TableDef[]): void {
        let cache = this._profileCaches.get(profileId);
        if (!cache) {
            cache = { dbSchemas: new Map() };
            this._profileCaches.set(profileId, cache);
        }
        let dbSchema = cache.dbSchemas.get(database);
        if (!dbSchema) {
            dbSchema = {};
            cache.dbSchemas.set(database, dbSchema);
        }
        dbSchema.tables = tables;
    }

    public static getCachedViews(profileId: string, database: string): TableDef[] | undefined {
        return this._profileCaches.get(profileId)?.dbSchemas.get(database)?.views;
    }

    public static setCachedViews(profileId: string, database: string, views: TableDef[]): void {
        let cache = this._profileCaches.get(profileId);
        if (!cache) {
            cache = { dbSchemas: new Map() };
            this._profileCaches.set(profileId, cache);
        }
        let dbSchema = cache.dbSchemas.get(database);
        if (!dbSchema) {
            dbSchema = {};
            cache.dbSchemas.set(database, dbSchema);
        }
        dbSchema.views = views;
    }

    public static getCachedProgrammability(profileId: string, database: string): ProgObjectDef[] | undefined {
        return this._profileCaches.get(profileId)?.dbSchemas.get(database)?.programmability;
    }

    public static setCachedProgrammability(profileId: string, database: string, objects: ProgObjectDef[]): void {
        let cache = this._profileCaches.get(profileId);
        if (!cache) {
            cache = { dbSchemas: new Map() };
            this._profileCaches.set(profileId, cache);
        }
        let dbSchema = cache.dbSchemas.get(database);
        if (!dbSchema) {
            dbSchema = {};
            cache.dbSchemas.set(database, dbSchema);
        }
        dbSchema.programmability = objects;
    }

    /**
     * Helper to load tables list for the active profile database (used by IntelliSense)
     */
    public static async getTablesForActiveProfile(context: vscode.ExtensionContext): Promise<TableDef[]> {
        const activeProfile = ConnectionManager.getActiveProfile(context);
        if (!activeProfile) {
            return [];
        }

        const dbName = activeProfile.database || 'master';
        let tables = this.getCachedTables(activeProfile.id, dbName);

        if (!tables) {
            const secretPayload = await ConnectionManager.getSecretForProfile(context, activeProfile.id);
            const service = new SqlService(activeProfile, secretPayload, dbName);
            const sql = `
                SELECT t.name AS TableName, c.name AS ColumnName 
                FROM sys.tables t 
                INNER JOIN sys.columns c ON t.object_id = c.object_id
                ORDER BY t.name, c.name
            `;

            try {
                if (this._outputChannel) {
                    this._outputChannel.appendLine(`IntelliSense: Fetching tables for '${activeProfile.name}' (Database: ${dbName})...`);
                }
                const data = await service.executeSql(sql, this._outputChannel);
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
                this.setCachedTables(activeProfile.id, dbName, tables);
            } catch (err: any) {
                if (this._outputChannel) {
                    this._outputChannel.appendLine(`IntelliSense: Failed to load tables: ${err.message}`);
                }
                return [];
            }
        }

        return tables;
    }

    /**
     * Triggers a metadata reload for the active profile database
     */
    public static async refreshSchema(context: vscode.ExtensionContext): Promise<void> {
        const activeProfile = ConnectionManager.getActiveProfile(context);
        if (!activeProfile) {
            throw new Error('No active profile configured to fetch schema.');
        }

        const dbName = activeProfile.database || 'master';
        if (this._outputChannel) {
            this._outputChannel.appendLine(`Refreshing schema for active profile '${activeProfile.name}' (Database: ${dbName})...`);
        }

        // Force reload by fetching tables and saving to cache
        const secretPayload = await ConnectionManager.getSecretForProfile(context, activeProfile.id);
        const service = new SqlService(activeProfile, secretPayload, dbName);
        const sql = `
            SELECT t.name AS TableName, c.name AS ColumnName 
            FROM sys.tables t 
            INNER JOIN sys.columns c ON t.object_id = c.object_id
            ORDER BY t.name, c.name
        `;

        try {
            const data = await service.executeSql(sql, this._outputChannel);
            const newMap = new Map<string, TableDef>();

            for (const row of data) {
                const tableName = row['TableName'];
                const colName = row['ColumnName'];
                
                if (!newMap.has(tableName)) {
                    newMap.set(tableName, { name: tableName, columns: [] });
                }
                
                newMap.get(tableName)?.columns.push({ name: colName });
            }

            const tables = Array.from(newMap.values());
            this.setCachedTables(activeProfile.id, dbName, tables);
            this._isLoaded = true;

            if (this._outputChannel) {
                this._outputChannel.appendLine(`Schema refresh complete. Found ${tables.length} tables.`);
            }
        } catch (error: any) {
            if (this._outputChannel) {
                this._outputChannel.appendLine('Failed to refresh schema: ' + error.message);
            }
            throw error;
        }
    }
}
