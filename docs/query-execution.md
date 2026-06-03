# Query Execution

---

## Running a Query

Open any `.sql` file in the editor. You can execute it in three ways:

| Method | Action |
|---|---|
| Keyboard shortcut | Press `F5` |
| Code Lens | Click **▶ Execute SQL** at the top of the file |
| Editor toolbar | Open the Beet SQL Actions submenu → Execute Query |
| Sidebar | Click the **▶ Run** button in the Connection Configuration panel |

### Selection vs. Full File

- If text is **selected**, only the selected text is sent to SQL Server.
- If nothing is selected, the **entire file** is executed.

---

## Execution Flow

1. The active connection profile is retrieved. If none exists, the sidebar opens and prompts you to create one.
2. The secret (password / token) is fetched from encrypted storage.
3. A new `mssql` `ConnectionPool` is opened.
4. The SQL is executed using **streaming mode** — rows are collected as they arrive rather than waiting for the full result set.
5. On completion, the connection is closed and results are sent to the Results panel.
6. A history record (success or error) is written to the Query History.

---

## Status During Execution

### Status Bar
A spinning indicator appears in the right side of the status bar:

```
⟳ Executing SQL... (2.4s)
```

It updates every 100 ms with the elapsed time. On completion:

- **Success:** `✓ Executed in 2.41s - 1234 records`
- **Error:** `✗ Execution failed`
- **Cancelled:** `⊘ Cancelled`

The status bar item disappears automatically after 3 seconds.

### Sidebar Status Indicator
The Connection Configuration panel shows a coloured dot and label:

| State | Colour | Label |
|---|---|---|
| Idle | Grey | Idle |
| Executing | Blue (pulsing) | Executing... |
| Success | Green | Success |
| Error | Red | Error |
| Cancelled | Grey | Cancelled |

### Output Channel
The **Beet SQL Output** output channel (bottom panel → Output → Beet SQL Output) logs:
- Connection open/close events
- Token acquisition events (for Azure AD auth)
- `PRINT` / `RAISERROR` messages from the server (`Info` events)
- SQL errors

---

## Cancelling a Query

Press `Shift+F5`, click **⏹ Cancel** in the Code Lens, or click **⏹ Stop** in the sidebar to cancel the currently running query. The underlying `mssql` request is cancelled immediately.

Cancellation is also triggered automatically when VS Code deactivates the extension.

---

## Error Handling

If the query fails, the Results panel displays the error message with the profile name and a **Copy Error** button. The output channel also logs the raw error text.

---

## Connection Settings

The following connection options are hardcoded for all profiles:

| Option | Value |
|---|---|
| `encrypt` | `true` |
| `trustServerCertificate` | `true` |
| `connectTimeout` | 30 000 ms |
| `requestTimeout` | 60 000 ms |

For connection validation (Save Profile / Fetch Databases), `connectTimeout` is reduced to 10 000 ms to fail fast.
