# Schema Explorer & SQL IntelliSense

---

## Schema Explorer

The Schema Explorer is a tree view in the **Beet Data Tools** sidebar that lets you browse the structure of your SQL Server databases without leaving VS Code.

### Tree Hierarchy

```
└─ Profile Name  (server icon)
   └─ Database Name  (database icon)
      ├─ Tables  (folder icon)
      │  └─ TableName  (table icon)
      │     └─ ColumnName  (field icon)
      ├─ Views  (folder icon — placeholder)
      └─ Programmability  (folder icon — placeholder)
```

### How It Works

| Level | Data Source | Caching |
|---|---|---|
| Profiles | VS Code global state | Always available |
| Databases | `sys.databases` (filtered by `has_dbaccess`) | Cached after first load |
| Tables & Columns | `sys.tables` JOIN `sys.columns` | Cached after first load |

Caching is scoped per `profileId + databaseName`. Data is stored in memory for the current VS Code session.

### Refreshing the Schema

Click the **⟳ Refresh** button in the Schema Explorer view title bar, or run the `Refresh Schema` command. This clears the in-memory cache and reloads from the server.

The schema is also automatically refreshed when:
- A new profile is saved.
- The active profile is changed.

### Schema Cache (SchemaService)

The `SchemaService` module manages the in-memory cache:

- `getCachedDatabases(profileId)` / `setCachedDatabases(profileId, databases)`
- `getCachedTables(profileId, databaseName)` / `setCachedTables(profileId, databaseName, tables)`
- `getTablesForActiveProfile(context)` — used by the IntelliSense provider

---

## SQL IntelliSense

When editing a `.sql` file, the extension provides autocomplete suggestions for:

- **Table names** — shown as `Class` kind items with the detail `Beet SQL Table`
- **Column names** — shown as `Field` kind items with the detail `Column in <TableName>` or `Column in multiple tables` when the same column name appears in more than one table

### Trigger

Completions are triggered automatically by VS Code's completion mechanism, including when you type `.`.

### Data Source

IntelliSense uses the same schema cache as the Schema Explorer (active profile, active database). If the schema has not been loaded yet, no completions are shown until the cache is populated (which happens the first time the Schema Explorer expands the Tables node).

### Deduplication

If the same column name exists in multiple tables, only one completion item is kept and its detail is updated to `Column in multiple tables` to indicate the ambiguity.
