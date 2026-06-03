# Connection Profiles

Beet MSSQL Data Tools uses **profiles** to store all information needed to connect to a SQL Server instance. Profiles are persisted in VS Code's global state (survives workspace changes) and sensitive credentials are stored in VS Code's encrypted secret storage.

---

## Creating a Profile

1. Open the **Beet Data Tools** panel in the Activity Bar.
2. In the **Connection Configuration** section, click the **➕** button next to the profile selector.
3. Fill in the required fields (described below).
4. Click **Save Profile**.

When you save, the extension **validates the connection** before persisting the profile. If the connection fails, an error is shown and the profile is not saved.

---

## Profile Fields

| Field | Required | Description |
|---|---|---|
| **Profile Name** | Always | A friendly label shown in the status bar and all pickers |
| **Auth Mode** | Always | One of: `Service Principal`, `Device Code`, `SQL Login`, `Windows Auth` |
| **Server Address** | Always | Hostname or IP (e.g. `myserver.database.windows.net`). `http://` / `https://` prefixes are stripped automatically |
| **Database** | Always | Target database. Defaults to `master` |
| **Port** | Always | Defaults to `1433` |
| **Tenant ID** | Service Principal, Device Code | Azure AD directory (tenant) ID |
| **Client ID** | Service Principal, Device Code | Azure AD application (client) ID |
| **Client Secret** | Service Principal | App registration client secret |
| **Username** | SQL Login, Windows Auth | SQL or domain username |
| **Domain** | Windows Auth | Active Directory domain (optional) |
| **Password** | SQL Login, Windows Auth | Stored encrypted; leave blank when editing to keep the existing value |

---

## Authentication Modes

### Service Principal
Uses Azure AD client credentials flow (`ConfidentialClientApplication` from MSAL). The extension acquires an OAuth 2.0 access token scoped to the SQL Server and passes it to the driver.

**Required:** Tenant ID, Client ID, Client Secret

The MSAL client application instance is cached in memory per `clientId|tenantId` pair to avoid re-creating it on every query.

---

### Device Code (MFA / Interactive)
Uses Azure AD device code flow (`PublicClientApplication` from MSAL). On first use, the extension:

1. Initiates the device code flow.
2. Displays the user code in a notification and copies it to the clipboard.
3. Offers to open the verification URL in the browser.

On subsequent queries within the same VS Code session, the extension attempts a **silent token refresh** from the MSAL token cache before falling back to a new device code flow.

**Required:** Tenant ID, Client ID

---

### SQL Login
Traditional username/password authentication using the `mssql` driver's `default` authentication type.

**Required:** Username, Password

---

### Windows Auth (NTLM)
Domain-based authentication using NTLM. Suitable for on-premises SQL Server joined to Active Directory.

**Required:** Username, Password  
**Optional:** Domain

---

## Fetching the Database List

In the profile form, click **Fetch List** next to the Database field to test the connection and populate a dropdown with all accessible databases on the server. You can then select a database from the list or type one manually.

---

## Switching the Active Profile

- **Status bar:** Click the `SQL Profile: <name>` item in the status bar (visible when a `.sql` file is open) to open a quick-pick list of all profiles.
- **Editor toolbar submenu:** Open the Beet SQL Actions submenu in the editor title bar.
- **Command Palette:** Run `Switch Profile`.
- **Sidebar:** Use the profile dropdown in the Connection Configuration panel.

Switching the active profile automatically:
- Updates the status bar.
- Refreshes the Schema Explorer.
- Refreshes Code Lens annotations.

---

## Switching the Active Database

- Click the `DB: <name>` item in the status bar.
- Use the `Switch Database` command.
- Use the editor title bar submenu.

The extension fetches the list of accessible databases from the server (with a progress notification) and lets you select one. The selection is persisted back to the profile.

---

## Editing a Profile

Select the profile from the dropdown in the Connection Configuration panel. Edit any field and click **Save Profile** to re-validate and persist. Leave the password/secret field blank to keep the existing stored secret.

---

## Deleting a Profile

Select the profile and click **Delete**. The profile and its stored secret are removed. If the deleted profile was active, the next available profile becomes active automatically.

---

## Security Notes

- Passwords and client secrets are stored using `vscode.ExtensionContext.secrets` (OS keychain / encrypted storage).
- Profile metadata (server, database, auth mode, IDs) is stored in `vscode.ExtensionContext.globalState` (unencrypted JSON). Do not store secrets in the Profile Name or Server fields.
- The secret field in the UI never displays the stored value — it is write-only.
