import * as vscode from 'vscode';
import { ConfigViewProvider } from './configViewProvider';
import { SqlCodeLensProvider } from './codeLensProvider';
import { ResultViewProvider } from './resultViewProvider';
import { SqlService } from './sqlService';
import { SchemaService } from './schemaService';
import { SchemaExplorerProvider } from './schemaExplorer';
import { SQLIntelliSenseProvider } from './intellisenseProvider';
import { ConnectionManager } from './connectionManager';
import { HistoryExplorerProvider, HistoryRecord, HistoryItem } from './historyExplorer';

let outputChannel: vscode.OutputChannel;
let statusBarItem: vscode.StatusBarItem;
let activeSqlService: SqlService | null = null;
let isExecutionCancelled = false;
export let resultProvider: ResultViewProvider;

export function activate(context: vscode.ExtensionContext) {
    console.log('Beet SQL Client is now active');

    outputChannel = vscode.window.createOutputChannel('Beet SQL Output');
    context.subscriptions.push(outputChannel);
    SchemaService.initialize(outputChannel);

    ConnectionManager.initialize(context);

    // Register Webview Provider for the SideBar Configuration
    const configProvider = new ConfigViewProvider(context.extensionUri, context);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(ConfigViewProvider.viewType, configProvider)
    );

    // Register Results Panel
    resultProvider = new ResultViewProvider(context.extensionUri);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(ResultViewProvider.viewType, resultProvider)
    );

    // Register Schema Explorer TreeView
    const schemaExplorer = new SchemaExplorerProvider(context, outputChannel);
    context.subscriptions.push(
        vscode.window.registerTreeDataProvider('beet-data-sql.schemaExplorer', schemaExplorer)
    );

    // Register History Explorer TreeView
    const historyExplorer = new HistoryExplorerProvider(context);
    context.subscriptions.push(
        vscode.window.registerTreeDataProvider('beet-data-sql.historyExplorer', historyExplorer)
    );

    const refreshSchemaCmd = vscode.commands.registerCommand('beet-data-sql.refreshSchema', async () => {
        try {
            await SchemaService.refreshSchema(context);
        } catch (err: any) {
            vscode.window.showErrorMessage('Failed to refresh schema: ' + err.message);
        }
        schemaExplorer.refresh();
    });
    context.subscriptions.push(refreshSchemaCmd);

    // Register SQL IntelliSense
    const intelliSenseProvider = new SQLIntelliSenseProvider(context);
    context.subscriptions.push(
        vscode.languages.registerCompletionItemProvider('sql', intelliSenseProvider, '.')
    );

    const switchProfileCmd = vscode.commands.registerCommand('beet-data-sql.switchProfile', async () => {
        const profiles = ConnectionManager.getProfiles(context);
        if (profiles.length === 0) {
            vscode.window.showErrorMessage('No profiles available. Create one first!');
            return;
        }

        const items = profiles.map(p => ({ label: p.name, description: p.authMode, profileId: p.id }));
        const selected = await vscode.window.showQuickPick(items, { placeHolder: 'Select active SQL Profile' });
        if (selected) {
            await ConnectionManager.setActiveProfile(context, selected.profileId);
            schemaExplorer.refresh();
        }
    });

    const switchDatabaseCmd = vscode.commands.registerCommand('beet-data-sql.switchDatabase', async () => {
        const activeProfile = ConnectionManager.getActiveProfile(context);
        if (!activeProfile) {
            vscode.window.showErrorMessage('No active SQL Profile. Please select or create one in the sidebar.');
            return;
        }

        let databases = SchemaService.getCachedDatabases(activeProfile.id);

        if (!databases || databases.length === 0) {
            // Load databases with progress indicator
            await vscode.window.withProgress({
                location: vscode.ProgressLocation.Notification,
                title: `Loading databases from ${activeProfile.server}...`,
                cancellable: false
            }, async (progress) => {
                try {
                    const secretPayload = await ConnectionManager.getSecretForProfile(context, activeProfile.id);
                    const service = new SqlService(activeProfile, secretPayload);
                    databases = await service.getDatabases(outputChannel);
                    if (databases && databases.length > 0) {
                        SchemaService.setCachedDatabases(activeProfile.id, databases);
                    }
                } catch (e: any) {
                    vscode.window.showErrorMessage(`Failed to retrieve databases: ${e.message}`);
                }
            });
        }

        if (!databases || databases.length === 0) {
            vscode.window.showWarningMessage('No databases found on this SQL Server.');
            return;
        }

        const currentDb = activeProfile.database || 'master';
        const selectedDb = await vscode.window.showQuickPick(databases, {
            placeHolder: `Select active Database (Current: ${currentDb})`
        });

        if (selectedDb) {
            activeProfile.database = selectedDb;
            await ConnectionManager.saveProfile(context, activeProfile);
            vscode.window.showInformationMessage(`Switched active database to '${selectedDb}'`);
        }
    });

    const injectSqlCmd = vscode.commands.registerCommand('beet-data-sql.history.inject', (record: HistoryRecord) => {
        const editor = vscode.window.activeTextEditor;
        if (editor && editor.document.languageId === 'sql') {
            editor.edit(editBuilder => {
                editBuilder.insert(editor.selection.active, record.fullSql);
            });
        } else {
            vscode.workspace.openTextDocument({ language: 'sql', content: record.fullSql }).then(doc => {
                vscode.window.showTextDocument(doc);
            });
        }
    });

    const deleteHistoryItemCmd = vscode.commands.registerCommand('beet-data-sql.history.delete', async (item: HistoryItem) => {
        if (item && item.record) {
            await HistoryExplorerProvider.deleteRecord(context, item.record.id);
            historyExplorer.refresh();
            vscode.window.showInformationMessage('Query history item deleted.');
        }
    });

    const clearAllHistoryCmd = vscode.commands.registerCommand('beet-data-sql.history.clearAll', async () => {
        const confirmation = await vscode.window.showWarningMessage('Are you sure you want to clear all query history?', { modal: true }, 'Yes');
        if (confirmation === 'Yes') {
            await HistoryExplorerProvider.clearAll(context);
            historyExplorer.refresh();
            vscode.window.showInformationMessage('All query history cleared.');
        }
    });

    const executeCmd = vscode.commands.registerCommand('universalSql.execute', async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor || editor.document.languageId !== 'sql') {
            vscode.window.showErrorMessage('No active SQL file. Open a .sql file to execute.');
            return;
        }

        const selection = editor.selection;
        const text = selection.isEmpty ? editor.document.getText() : editor.document.getText(selection);

        if (!text || text.trim() === '') {
            vscode.window.showErrorMessage('SQL script is empty.');
            return;
        }

        const activeProfile = ConnectionManager.getActiveProfile(context);

        if (!activeProfile) {
            vscode.commands.executeCommand('beet-data-sql.configView.focus');
            vscode.window.showErrorMessage('No connection profile found. Please create one in the sidebar.');
            return;
        }

        isExecutionCancelled = false;
        resultProvider.updateLoading();
        configProvider.updateStatus('executing');

        let startTime = Date.now();
        statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
        statusBarItem.text = `$(sync~spin) Executing SQL... (0.0s)`;
        statusBarItem.show();

        const timerInterval = setInterval(() => {
            const currentElapsed = ((Date.now() - startTime) / 1000).toFixed(1);
            statusBarItem.text = `$(sync~spin) Executing SQL... (${currentElapsed}s)`;
        }, 100);

        try {
            const secretPayload = await ConnectionManager.getSecretForProfile(context, activeProfile.id);
            activeSqlService = new SqlService(activeProfile, secretPayload);

            outputChannel.show(true);
            const data = await activeSqlService.executeSql(text, outputChannel);

            clearInterval(timerInterval);
            const totalElapsed = ((Date.now() - startTime) / 1000).toFixed(2);
            statusBarItem.text = `$(check) Executed in ${totalElapsed}s - ${data.length} records`;
            setTimeout(() => statusBarItem.dispose(), 3000);

            resultProvider.updateResults(data, totalElapsed);

            // Log History
            await HistoryExplorerProvider.pushRecord(context, activeProfile.name, text, 'success', totalElapsed);
            historyExplorer.refresh();

            configProvider.updateStatus('success', `Executed in ${totalElapsed}s`);

        } catch (error: any) {
            clearInterval(timerInterval);
            statusBarItem.text = `$(error) Execution failed`;
            setTimeout(() => statusBarItem.dispose(), 3000);

            resultProvider.updateError(error.message, activeProfile.name);

            // Log History Fake Elapsed
            const totalElapsed = ((Date.now() - startTime) / 1000).toFixed(2);
            await HistoryExplorerProvider.pushRecord(context, activeProfile.name, text, 'error', totalElapsed);
            historyExplorer.refresh();

            if (isExecutionCancelled) {
                configProvider.updateStatus('cancelled');
            } else {
                configProvider.updateStatus('error', error.message);
            }

        } finally {
            activeSqlService = null;
        }
    });

    const cancelCmd = vscode.commands.registerCommand('universalSql.cancel', () => {
        if (activeSqlService) {
            isExecutionCancelled = true;
            activeSqlService.cancelExecution();
            outputChannel.appendLine('Execution was manually cancelled.');
            resultProvider.updateError('Execution manually cancelled by user.', 'System');
            statusBarItem.text = `$(stop-circle) Cancelled`;
            setTimeout(() => statusBarItem.dispose(), 3000);
            vscode.window.showInformationMessage('SQL Execution Cancelled.');
            activeSqlService = null;
            configProvider.updateStatus('cancelled');
        } else {
            vscode.window.showInformationMessage('No active execution to cancel.');
        }
    });

    // CodeLens Provider setup
    const codeLensProvider = new SqlCodeLensProvider(context);
    const codeLensReg = vscode.languages.registerCodeLensProvider({ language: 'sql' }, codeLensProvider);

    const refreshCodeLensCmd = vscode.commands.registerCommand('beet-data-sql.refreshCodeLens', () => {
        codeLensProvider.refresh();
    });

    // Update status bar visibility when active editor changes
    const editorChangeSub = vscode.window.onDidChangeActiveTextEditor(() => {
        ConnectionManager.updateStatusBarVisibility();
    });

    // Run initial check for status bar visibility
    ConnectionManager.updateStatusBarVisibility();

    context.subscriptions.push(
        executeCmd,
        cancelCmd,
        switchProfileCmd,
        switchDatabaseCmd,
        injectSqlCmd,
        deleteHistoryItemCmd,
        clearAllHistoryCmd,
        codeLensReg,
        refreshCodeLensCmd,
        editorChangeSub
    );
}

export function deactivate() {
    if (activeSqlService) {
        activeSqlService.cancelExecution();
    }
}
