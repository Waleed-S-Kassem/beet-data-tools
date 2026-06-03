import * as vscode from 'vscode';
import { ConnectionManager } from './connectionManager';

export class SqlCodeLensProvider implements vscode.CodeLensProvider {
    private _onDidChangeCodeLenses: vscode.EventEmitter<void> = new vscode.EventEmitter<void>();
    public readonly onDidChangeCodeLenses: vscode.Event<void> = this._onDidChangeCodeLenses.event;

    constructor(private context: vscode.ExtensionContext) {
        // Also refresh lenses when configuration changes
        context.subscriptions.push(
            vscode.workspace.onDidChangeConfiguration(() => this.refresh())
        );
    }

    public refresh() {
        this._onDidChangeCodeLenses.fire();
    }

    public provideCodeLenses(
        document: vscode.TextDocument,
        token: vscode.CancellationToken
    ): vscode.ProviderResult<vscode.CodeLens[]> {
        const lenses: vscode.CodeLens[] = [];
        const range = new vscode.Range(0, 0, 0, 0);

        const activeProfile = ConnectionManager.getActiveProfile(this.context);
        const profileName = activeProfile ? activeProfile.name : 'None';

        lenses.push(
            new vscode.CodeLens(range, {
                title: '▶ Execute SQL',
                command: 'universalSql.execute',
                tooltip: 'Run SQL query (F5)'
            })
        );

        lenses.push(
            new vscode.CodeLens(range, {
                title: '⏹ Cancel',
                command: 'universalSql.cancel',
                tooltip: 'Cancel execution (Shift+F5)'
            })
        );

        lenses.push(
            new vscode.CodeLens(range, {
                title: `🔌 Profile: ${profileName}`,
                command: 'beet-data-sql.switchProfile',
                tooltip: 'Switch connection profile'
            })
        );

        const dbName = activeProfile && activeProfile.database ? activeProfile.database : 'master';
        lenses.push(
            new vscode.CodeLens(range, {
                title: `🛢 Database: ${dbName}`,
                command: 'beet-data-sql.switchDatabase',
                tooltip: 'Switch active database'
            })
        );

        return lenses;
    }
}
