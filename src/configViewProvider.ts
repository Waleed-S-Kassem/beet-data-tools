import * as vscode from 'vscode';
import { ConnectionManager, SqlProfile, AuthMode } from './connectionManager';
import { SqlService } from './sqlService';

export class ConfigViewProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'beet-data-sql.configView';
    private _view?: vscode.WebviewView;
    private _currentStatus: { status: string; message?: string } = { status: 'idle' };

    constructor(
        private readonly _extensionUri: vscode.Uri,
        private readonly _context: vscode.ExtensionContext
    ) { }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken
    ) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(async data => {
            switch (data.type) {
                case 'saveConfig': {
                    const profile: SqlProfile = {
                        id: data.profileId,
                        name: data.profileName,
                        authMode: data.authMode as AuthMode,
                        server: data.server,
                        database: data.database,
                        port: data.port ? parseInt(data.port) : 1433,
                        clientId: data.clientId,
                        tenantId: data.tenantId,
                        username: data.username,
                        domain: data.domain
                    };

                    const secret = data.secretPayload || (await ConnectionManager.getSecretForProfile(this._context, profile.id)) || '';

                    // Try to connect to validate
                    const sqlService = new SqlService(profile, secret);
                    const configOutput = vscode.window.createOutputChannel('Beet SQL Config');
                    
                    try {
                        // Validate connection
                        await sqlService.testConnection(configOutput);
                        
                        // Load available databases from the server
                        const databases = await sqlService.getDatabases(configOutput);

                        // Save the profile
                        await ConnectionManager.saveProfile(this._context, profile, data.secretPayload);
                        
                        // Respond to webview with success and databases list
                        this._view?.webview.postMessage({
                            type: 'saveSuccess',
                            profileId: profile.id,
                            databases
                        });
                        vscode.window.showInformationMessage(`Profile '${profile.name}' validated and saved successfully!`);
                        
                        this._sendDataToWebview();
                    } catch (err: any) {
                        this._view?.webview.postMessage({
                            type: 'validationFailed',
                            error: err.message || 'Unknown connection error'
                        });
                        vscode.window.showErrorMessage(`Connection validation failed: ${err.message}`);
                    }
                    configOutput.dispose();
                    break;
                }
                case 'fetchDatabases': {
                    const tempProfile: SqlProfile = {
                        id: data.profileId || 'temp-fetch',
                        name: data.profileName || 'Temp',
                        authMode: data.authMode as AuthMode,
                        server: data.server,
                        database: data.database,
                        port: data.port ? parseInt(data.port) : 1433,
                        clientId: data.clientId,
                        tenantId: data.tenantId,
                        username: data.username,
                        domain: data.domain
                    };
                    const secret = data.secretPayload || (await ConnectionManager.getSecretForProfile(this._context, tempProfile.id)) || '';
                    const sqlService = new SqlService(tempProfile, secret);
                    const configOutput = vscode.window.createOutputChannel('Beet SQL Config');
                    try {
                        await sqlService.testConnection(configOutput);
                        const databases = await sqlService.getDatabases(configOutput);
                        this._view?.webview.postMessage({
                            type: 'databasesFetched',
                            success: true,
                            databases
                        });
                    } catch (err: any) {
                        this._view?.webview.postMessage({
                            type: 'databasesFetched',
                            success: false,
                            error: err.message || 'Connection failed'
                        });
                    }
                    configOutput.dispose();
                    break;
                }
                case 'requestData': {
                    this._sendDataToWebview();
                    break;
                }
                case 'selectProfile': {
                    await ConnectionManager.setActiveProfile(this._context, data.profileId);
                    this._sendDataToWebview();
                    break;
                }
                case 'deleteProfile': {
                    await ConnectionManager.removeProfile(this._context, data.profileId);
                    vscode.window.showInformationMessage(`Profile deleted.`);
                    this._sendDataToWebview();
                    break;
                }
                case 'runQuery': {
                    vscode.commands.executeCommand('universalSql.execute');
                    break;
                }
                case 'stopQuery': {
                    vscode.commands.executeCommand('universalSql.cancel');
                    break;
                }
            }
        });

        // Listen to refresh events explicitly called from other places
        vscode.commands.registerCommand('beet-data-sql.refreshConfigurationPanel', () => {
            this._sendDataToWebview();
        });
    }

    private async _sendDataToWebview() {
        const profiles = ConnectionManager.getProfiles(this._context);
        const activeProfile = ConnectionManager.getActiveProfile(this._context);
        this._view?.webview.postMessage({
            type: 'loadData',
            profiles,
            activeProfile,
            executionStatus: this._currentStatus
        });

        // Load active profile databases in the background
        if (activeProfile) {
            try {
                const secret = (await ConnectionManager.getSecretForProfile(this._context, activeProfile.id)) || '';
                const sqlService = new SqlService(activeProfile, secret);
                const configOutput = vscode.window.createOutputChannel('Beet SQL Config');
                const databases = await sqlService.getDatabases(configOutput);
                this._view?.webview.postMessage({
                    type: 'activeDatabases',
                    profileId: activeProfile.id,
                    databases
                });
                configOutput.dispose();
            } catch (e) {}
        }
    }

    public updateStatus(status: 'idle' | 'executing' | 'cancelled' | 'success' | 'error', message?: string) {
        this._currentStatus = { status, message };
        this._view?.webview.postMessage({
            type: 'statusUpdate',
            status,
            message
        });
    }

    private _getHtmlForWebview(webview: vscode.Webview) {
        const toolkitUri = webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, 'node_modules', '@vscode', 'webview-ui-toolkit', 'dist', 'toolkit.min.js'));

        return `<!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <script type="module" src="${toolkitUri}"></script>
            <style>
                body { padding: 10px; font-family: var(--vscode-font-family); }
                .form-group { margin-bottom: 12px; display: flex; flex-direction: column; }
                vscode-text-field, vscode-dropdown { width: 100%; margin-top: 4px; }
                .btn-group { display: flex; gap: 10px; margin-top: 15px; }
                .btn-group vscode-button { flex: 1; }
                hr { border: none; border-top: 1px solid var(--vscode-panel-border); margin: 15px 0; }
                .hidden { display: none !important; }
                
                input.combo-input {
                    width: 100%;
                    margin-top: 4px;
                    background: var(--vscode-input-background);
                    color: var(--vscode-input-foreground);
                    border: 1px solid var(--vscode-input-border, transparent);
                    padding: 6px 8px;
                    border-radius: 2px;
                    font-family: var(--vscode-font-family);
                    font-size: var(--vscode-font-size);
                    outline: none;
                    box-sizing: border-box;
                }
                input.combo-input:focus {
                    border-color: var(--vscode-focusBorder);
                }
                .validation-msg {
                    margin-top: 10px;
                    padding: 8px;
                    font-size: 11px;
                    border-radius: 3px;
                    display: none;
                    word-wrap: break-word;
                    white-space: pre-wrap;
                }
                .validation-msg.error {
                    background: rgba(229, 20, 0, 0.15);
                    border: 1px solid var(--vscode-testing-iconFailedColor, #e51400);
                    color: var(--vscode-errorForeground, #ff6b68);
                    display: block;
                }
                .validation-msg.success {
                    background: rgba(56, 138, 52, 0.15);
                    border: 1px solid var(--vscode-testing-iconPassedColor, #388a34);
                    color: var(--vscode-testing-iconPassedColor, #73c96c);
                    display: block;
                }
                .validation-msg.info {
                    background: rgba(0, 122, 204, 0.15);
                    border: 1px solid var(--vscode-progressBar-background, #007acc);
                    color: var(--vscode-textLink-foreground, #4fc1ff);
                    display: block;
                }
            </style>
        </head>
        <body>
            <div class="form-group">
                <label><strong>Select Profile</strong></label>
                <div style="display: flex; gap: 8px; margin-bottom: 8px;">
                    <vscode-dropdown id="profileSelect" style="flex: 1;"></vscode-dropdown>
                    <vscode-button id="newProfileBtn" appearance="icon" title="Create New Profile">
                        <span class="codicon codicon-add">➕</span>
                    </vscode-button>
                </div>
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 4px;">
                    <div style="display: flex; gap: 6px;">
                        <vscode-button id="sidebarRunBtn" style="padding: 0 8px;" title="Execute Query (F5)">
                            <span class="codicon codicon-play" style="margin-right: 4px;">▶️</span>Run
                        </vscode-button>
                        <vscode-button id="sidebarStopBtn" style="padding: 0 8px;" title="Cancel Execution (Shift+F5)" appearance="secondary" disabled>
                            <span class="codicon codicon-stop" style="margin-right: 4px;">⏹️</span>Stop
                        </vscode-button>
                    </div>
                    <div id="statusIndicator" style="display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--vscode-descriptionForeground);">
                        <span id="statusDot" style="width: 8px; height: 8px; border-radius: 50%; background-color: var(--vscode-descriptionForeground); display: inline-block;"></span>
                        <span id="statusText">Idle</span>
                    </div>
                </div>
            </div>

            <hr />

            <div id="profileForm">
                <div class="form-group">
                    <label>Profile Name</label>
                    <vscode-text-field id="profileName" placeholder="e.g. Prod"></vscode-text-field>
                </div>
                
                <div class="form-group">
                    <label>Auth Mode</label>
                    <vscode-dropdown id="authMode">
                        <vscode-option value="ServicePrincipal">Service Principal (Client ID & Secret)</vscode-option>
                        <vscode-option value="DeviceCode">MFA / Interactive (Device Code)</vscode-option>
                        <vscode-option value="SqlLogin">SQL Login (Username & Password)</vscode-option>
                        <vscode-option value="WindowsAuth">Windows Auth / NTLM</vscode-option>
                    </vscode-dropdown>
                </div>

                <div class="form-group">
                    <label>Server Address / Env URL</label>
                    <vscode-text-field id="server" placeholder="server name or localhost"></vscode-text-field>
                </div>
                
                <div style="display:flex; gap: 10px;">
                    <div class="form-group" style="flex:1;">
                        <div style="display: flex; align-items: center; justify-content: space-between;">
                            <label>Database</label>
                            <a href="#" id="fetchDatabasesLink" style="font-size: 11px; text-decoration: none; color: var(--vscode-textLink-foreground);">Fetch List</a>
                        </div>
                        <input id="database" class="combo-input" list="databaseList" value="master" placeholder="Select or type..." />
                        <datalist id="databaseList"></datalist>
                    </div>
                    <div class="form-group" style="flex:1;">
                        <label>Port</label>
                        <vscode-text-field id="port" value="1433"></vscode-text-field>
                    </div>
                </div>

                <!-- Auth Specific Groups -->
                <div id="section-tenantId" class="form-group hidden">
                    <label>Tenant ID / Directory ID</label>
                    <vscode-text-field id="tenantId"></vscode-text-field>
                </div>

                <div id="section-clientId" class="form-group hidden">
                    <label>Client ID (Application ID)</label>
                    <vscode-text-field id="clientId"></vscode-text-field>
                </div>

                <div id="section-username" class="form-group hidden">
                    <label>Username</label>
                    <vscode-text-field id="username"></vscode-text-field>
                </div>

                <div id="section-domain" class="form-group hidden">
                    <label>Domain</label>
                    <vscode-text-field id="domain" placeholder="Domain name (optional)"></vscode-text-field>
                </div>

                <div id="section-secret" class="form-group hidden">
                    <label id="secretLabel">Password / Client Secret</label>
                    <vscode-text-field id="secretPayload" type="password" placeholder="Leave blank to keep unchanged"></vscode-text-field>
                </div>

                <div id="validationBox" class="validation-msg"></div>

                <div class="btn-group">
                    <vscode-button id="saveBtn">Save Profile</vscode-button>
                    <vscode-button id="deleteBtn" appearance="secondary">Delete</vscode-button>
                </div>
            </div>

            <script>
                const vscode = acquireVsCodeApi();
                let isNewProfile = false;
                let currentProfileId = '';

                window.addEventListener('load', () => {
                    vscode.postMessage({ type: 'requestData' });
                });

                window.addEventListener('message', event => {
                    const message = event.data;
                    if (message.type === 'loadData') {
                        const profileSelect = document.getElementById('profileSelect');
                        profileSelect.innerHTML = '';
                        
                        if (message.profiles.length === 0) {
                            startNewProfile();
                        } else {
                            message.profiles.forEach(p => {
                                const opt = document.createElement('vscode-option');
                                opt.value = p.id;
                                opt.textContent = p.name;
                                profileSelect.appendChild(opt);
                            });
                            
                            isNewProfile = false;
                            
                            if (message.activeProfile) {
                                profileSelect.value = message.activeProfile.id;
                                populateForm(message.activeProfile);
                            } else {
                                profileSelect.value = message.profiles[0].id;
                                populateForm(message.profiles[0]);
                            }
                        }
                        if (message.executionStatus) {
                            updateStatusUI(message.executionStatus.status, message.executionStatus.message);
                        }
                        hideValidationBox();
                    } else if (message.type === 'statusUpdate') {
                        updateStatusUI(message.status, message.message);
                    } else if (message.type === 'activeDatabases' || message.type === 'saveSuccess') {
                        if (message.profileId === currentProfileId) {
                            updateDatabaseDatalist(message.databases);
                        }
                        if (message.type === 'saveSuccess') {
                            showValidationSuccess("Saved and connection verified!");
                            resetButtons();
                        }
                    } else if (message.type === 'validationFailed') {
                        showValidationError(message.error);
                        resetButtons();
                    } else if (message.type === 'databasesFetched') {
                        resetFetchLink();
                        if (message.success) {
                            updateDatabaseDatalist(message.databases);
                            showValidationSuccess("Successfully fetched " + message.databases.length + " databases!");
                        } else {
                            showValidationError(message.error);
                        }
                    }
                });

                function updateDatabaseDatalist(databases) {
                    const datalist = document.getElementById('databaseList');
                    datalist.innerHTML = '';
                    if (databases && databases.length > 0) {
                        databases.forEach(db => {
                            const option = document.createElement('option');
                            option.value = db;
                            datalist.appendChild(option);
                        });
                    }
                }

                function showValidationError(msg) {
                    const box = document.getElementById('validationBox');
                    box.className = "validation-msg error";
                    box.textContent = msg;
                }

                function showValidationSuccess(msg) {
                    const box = document.getElementById('validationBox');
                    box.className = "validation-msg success";
                    box.textContent = msg;
                }

                function showValidationInfo(msg) {
                    const box = document.getElementById('validationBox');
                    box.className = "validation-msg info";
                    box.textContent = msg;
                }

                function hideValidationBox() {
                    const box = document.getElementById('validationBox');
                    box.className = "validation-msg";
                    box.textContent = "";
                }

                function resetButtons() {
                    document.getElementById('saveBtn').disabled = false;
                }

                function resetFetchLink() {
                    const link = document.getElementById('fetchDatabasesLink');
                    link.textContent = "Fetch List";
                    link.style.pointerEvents = "auto";
                    link.style.opacity = "1";
                }

                function populateForm(p) {
                    currentProfileId = p.id;
                    document.getElementById('profileName').value = p.name || '';
                    document.getElementById('authMode').value = p.authMode || 'ServicePrincipal';
                    document.getElementById('server').value = p.server || '';
                    document.getElementById('database').value = p.database || 'master';
                    document.getElementById('port').value = p.port || '';
                    
                    document.getElementById('clientId').value = p.clientId || '';
                    document.getElementById('tenantId').value = p.tenantId || '';
                    document.getElementById('username').value = p.username || '';
                    document.getElementById('domain').value = p.domain || '';
                    document.getElementById('secretPayload').value = ''; // never show secret
                    
                    updateFormVisibility();
                    hideValidationBox();
                    resetButtons();
                    resetFetchLink();
                    document.getElementById('databaseList').innerHTML = '';
                }

                function startNewProfile() {
                    isNewProfile = true;
                    currentProfileId = 'profile-' + Date.now();
                    document.getElementById('profileSelect').value = '';
                    document.getElementById('profileName').value = 'New Profile';
                    document.getElementById('authMode').value = 'SqlLogin';
                    document.getElementById('server').value = '';
                    document.getElementById('database').value = 'master';
                    document.getElementById('port').value = '1433';
                    
                    document.getElementById('clientId').value = '';
                    document.getElementById('tenantId').value = '';
                    document.getElementById('username').value = '';
                    document.getElementById('domain').value = '';
                    document.getElementById('secretPayload').value = '';
                    
                    updateFormVisibility();
                    hideValidationBox();
                    resetButtons();
                    resetFetchLink();
                    document.getElementById('databaseList').innerHTML = '';
                }

                document.getElementById('newProfileBtn').addEventListener('click', startNewProfile);

                document.getElementById('profileSelect').addEventListener('change', (e) => {
                    const selectedId = e.target.value;
                    if (selectedId) {
                        vscode.postMessage({ type: 'selectProfile', profileId: selectedId });
                    }
                });

                document.getElementById('sidebarRunBtn').addEventListener('click', () => {
                    vscode.postMessage({ type: 'runQuery' });
                });

                document.getElementById('sidebarStopBtn').addEventListener('click', () => {
                    vscode.postMessage({ type: 'stopQuery' });
                });

                function updateStatusUI(status, message) {
                    const statusText = document.getElementById('statusText');
                    const statusDot = document.getElementById('statusDot');
                    const runBtn = document.getElementById('sidebarRunBtn');
                    const stopBtn = document.getElementById('sidebarStopBtn');
                    
                    if (status === 'executing') {
                        statusDot.style.backgroundColor = 'var(--vscode-progressBar-background, #007acc)';
                        statusDot.style.boxShadow = '0 0 4px var(--vscode-progressBar-background)';
                        statusText.textContent = 'Executing...';
                        statusText.title = 'Executing query';
                        runBtn.disabled = true;
                        stopBtn.disabled = false;
                    } else {
                        runBtn.disabled = false;
                        stopBtn.disabled = true;
                        statusDot.style.boxShadow = 'none';
                        
                        if (status === 'success') {
                            statusDot.style.backgroundColor = 'var(--vscode-testing-iconPassedColor, #388a34)';
                            statusText.textContent = 'Success';
                            statusText.title = message || 'Execution succeeded';
                        } else if (status === 'error') {
                            statusDot.style.backgroundColor = 'var(--vscode-testing-iconFailedColor, #e51400)';
                            statusText.textContent = 'Error';
                            statusText.title = message || 'Execution failed';
                        } else if (status === 'cancelled') {
                            statusDot.style.backgroundColor = 'var(--vscode-testing-iconUnqueuedColor, #848484)';
                            statusText.textContent = 'Cancelled';
                            statusText.title = 'Execution cancelled';
                        } else {
                            statusDot.style.backgroundColor = 'var(--vscode-descriptionForeground, #848484)';
                            statusText.textContent = 'Idle';
                            statusText.title = 'Idle';
                        }
                    }
                }

                document.getElementById('authMode').addEventListener('change', updateFormVisibility);

                function updateFormVisibility() {
                    const mode = document.getElementById('authMode').value;
                    
                    document.querySelectorAll('[id^="section-"]').forEach(el => el.classList.add('hidden'));

                    if (mode === 'ServicePrincipal') {
                        document.getElementById('section-tenantId').classList.remove('hidden');
                        document.getElementById('section-clientId').classList.remove('hidden');
                        document.getElementById('section-secret').classList.remove('hidden');
                        document.getElementById('secretLabel').textContent = 'Client Secret';
                    } else if (mode === 'DeviceCode') {
                        document.getElementById('section-tenantId').classList.remove('hidden');
                        document.getElementById('section-clientId').classList.remove('hidden');
                    } else if (mode === 'SqlLogin') {
                        document.getElementById('section-username').classList.remove('hidden');
                        document.getElementById('section-secret').classList.remove('hidden');
                        document.getElementById('secretLabel').textContent = 'SQL Password';
                    } else if (mode === 'WindowsAuth') {
                        document.getElementById('section-domain').classList.remove('hidden');
                        document.getElementById('section-username').classList.remove('hidden');
                        document.getElementById('section-secret').classList.remove('hidden');
                        document.getElementById('secretLabel').textContent = 'Windows Password';
                    }
                }

                document.getElementById('fetchDatabasesLink').addEventListener('click', (e) => {
                    e.preventDefault();
                    
                    const link = document.getElementById('fetchDatabasesLink');
                    link.textContent = "Fetching...";
                    link.style.pointerEvents = "none";
                    link.style.opacity = "0.5";
                    
                    showValidationInfo("Testing connection and retrieving databases...");
                    
                    const profileName = document.getElementById('profileName').value;
                    
                    vscode.postMessage({
                        type: 'fetchDatabases',
                        profileId: currentProfileId,
                        profileName: profileName,
                        authMode: document.getElementById('authMode').value,
                        server: document.getElementById('server').value,
                        database: document.getElementById('database').value,
                        port: document.getElementById('port').value,
                        clientId: document.getElementById('clientId').value,
                        tenantId: document.getElementById('tenantId').value,
                        username: document.getElementById('username').value,
                        domain: document.getElementById('domain').value,
                        secretPayload: document.getElementById('secretPayload').value
                    });
                });

                document.getElementById('saveBtn').addEventListener('click', () => {
                    const saveBtn = document.getElementById('saveBtn');
                    saveBtn.disabled = true;
                    showValidationInfo("Validating connection to SQL server...");

                    const profileName = document.getElementById('profileName').value;
                    let idToSave = currentProfileId;
                    
                    if (isNewProfile) {
                       idToSave = profileName.toLowerCase().replace(/[^a-z0-9]/g, '-') + '-' + Date.now().toString().slice(-4);
                    }

                    vscode.postMessage({
                        type: 'saveConfig',
                        profileId: idToSave,
                        profileName: profileName,
                        authMode: document.getElementById('authMode').value,
                        server: document.getElementById('server').value,
                        database: document.getElementById('database').value,
                        port: document.getElementById('port').value,
                        clientId: document.getElementById('clientId').value,
                        tenantId: document.getElementById('tenantId').value,
                        username: document.getElementById('username').value,
                        domain: document.getElementById('domain').value,
                        secretPayload: document.getElementById('secretPayload').value
                    });
                });

                document.getElementById('deleteBtn').addEventListener('click', () => {
                    if (currentProfileId && !isNewProfile) {
                        vscode.postMessage({ type: 'deleteProfile', profileId: currentProfileId });
                    }
                });
            </script>
        </body>
        </html>`;
    }
}
