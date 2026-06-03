import * as vscode from 'vscode';

export interface HistoryRecord {
    id: string;
    timestamp: number;
    profileName: string;
    sqlSnippet: string;
    fullSql: string;
    status: 'success' | 'error';
    duration: string;
}

export class HistoryExplorerProvider implements vscode.TreeDataProvider<HistoryItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<HistoryItem | undefined | void> = new vscode.EventEmitter<HistoryItem | undefined | void>();
    readonly onDidChangeTreeData: vscode.Event<HistoryItem | undefined | void> = this._onDidChangeTreeData.event;
    private static readonly HISTORY_KEY = 'beet-data-sql-history';

    constructor(private context: vscode.ExtensionContext) { }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: HistoryItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: HistoryItem): Thenable<HistoryItem[]> {
        if (element) {
            return Promise.resolve([]);
        }

        const history = this.context.globalState.get<HistoryRecord[]>(HistoryExplorerProvider.HISTORY_KEY) || [];

        if (history.length === 0) {
            return Promise.resolve([new HistoryItem('No query history available', vscode.TreeItemCollapsibleState.None)]);
        }

        return Promise.resolve(history.map(record => new HistoryItem(
            record.sqlSnippet,
            vscode.TreeItemCollapsibleState.None,
            record
        )));
    }

    public static async pushRecord(context: vscode.ExtensionContext, profileName: string, fullSql: string, status: 'success' | 'error', duration: string) {
        let history = context.globalState.get<HistoryRecord[]>(this.HISTORY_KEY) || [];

        // Remove old history keeping only the latest 50
        if (history.length >= 50) {
            history.pop();
        }

        const cleanSql = fullSql.replace(/[\n\r]+/g, ' ').trim();
        const snippet = cleanSql.length > 50 ? cleanSql.substring(0, 50) + '...' : cleanSql;

        const record: HistoryRecord = {
            id: Date.now().toString(),
            timestamp: Date.now(),
            profileName,
            sqlSnippet: snippet,
            fullSql,
            status,
            duration
        };

        history.unshift(record);
        await context.globalState.update(this.HISTORY_KEY, history);
    }

    public static async deleteRecord(context: vscode.ExtensionContext, id: string): Promise<void> {
        let history = context.globalState.get<HistoryRecord[]>(this.HISTORY_KEY) || [];
        history = history.filter(record => record.id !== id);
        await context.globalState.update(this.HISTORY_KEY, history);
    }

    public static async clearAll(context: vscode.ExtensionContext): Promise<void> {
        await context.globalState.update(this.HISTORY_KEY, []);
    }
}

export class HistoryItem extends vscode.TreeItem {
    constructor(
        public readonly label: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly record?: HistoryRecord
    ) {
        super(label, collapsibleState);

        if (this.record) {
            this.contextValue = 'historyItem';
            const dateStr = new Date(this.record.timestamp).toLocaleTimeString();
            this.description = `${dateStr} - ${this.record.profileName}`;

            // Build rich tooltip
            const md = new vscode.MarkdownString();
            md.appendMarkdown(`**Profile:** ${this.record.profileName}\n\n`);
            md.appendMarkdown(`**Status:** ${this.record.status === 'success' ? '✅ Success' : '❌ Error'} (${this.record.duration}s)\n\n`);
            md.appendCodeblock(this.record.fullSql, 'sql');
            this.tooltip = md;

            this.iconPath = new vscode.ThemeIcon(this.record.status === 'success' ? 'pass' : 'error');

            this.command = {
                command: 'beet-data-sql.history.inject',
                title: 'Inject SQL',
                arguments: [this.record]
            };
        } else {
            this.iconPath = new vscode.ThemeIcon('history');
        }
    }
}
