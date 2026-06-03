# Status Bar & Code Lens

---

## Status Bar

When a `.sql` file is the active editor, two status bar items appear on the **left** side of the VS Code status bar.

### Profile Item

```
 SQL Profile: Prod
```

- Clicking opens the **Switch Profile** quick-pick.
- Displays "No SQL Profile" when no profiles exist.

### Database Item

```
 DB: my_database
```

- Clicking opens the **Switch Database** quick-pick.
- Displays "No DB" when no profile is active.
- Shows `master` when the profile has no explicit database set.

Both items are **hidden** when the active editor is not a `.sql` file. Visibility is re-evaluated every time the active text editor changes.

---

## Code Lens

Code Lens annotations appear at the very top of every `.sql` file (line 1, column 0). They are always visible regardless of file content.

### Available Lenses

| Lens | Command | Tooltip |
|---|---|---|
| `▶ Execute SQL` | `universalSql.execute` | Run SQL query (F5) |
| `⏹ Cancel` | `universalSql.cancel` | Cancel execution (Shift+F5) |
| `🔌 Profile: <name>` | `beet-data-sql.switchProfile` | Switch connection profile |
| `🛢 Database: <name>` | `beet-data-sql.switchDatabase` | Switch active database |

### Refreshing Code Lens

Code Lens annotations are refreshed automatically when:
- The active profile changes (via `setActiveProfile`).
- VS Code configuration changes.
- The `beet-data-sql.refreshCodeLens` internal command is invoked.

---

## Editor Title Bar Submenu

When a `.sql` file is open, a **Beet SQL Actions** submenu (database icon) appears in the editor title bar. It contains:

- Execute Query
- Cancel Execution
- Switch Profile
- Switch Database
