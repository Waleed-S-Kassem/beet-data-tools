# Query History

The **Query History** view in the Beet Data Tools sidebar tracks the last 50 executed queries across all profiles and sessions.

---

## History Items

Each entry in the tree shows:

- **Label:** First 50 characters of the SQL (newlines collapsed to spaces), truncated with `...`
- **Description:** Execution time + profile name (e.g. `14:32:05 - Prod`)
- **Icon:** Green checkmark for success, red error icon for failed queries
- **Tooltip (hover):** Full SQL with syntax highlighting, profile name, status, and duration

---

## Injecting SQL from History

Click any history item to inject its full SQL into the current editor:

- If a `.sql` file is open, the SQL is inserted at the cursor position.
- If no `.sql` file is open, a new untitled `.sql` document is created with the SQL as its content.

---

## Deleting a History Item

Right-click (or use the inline trash icon) on any history item and select **Delete History Item**. The item is removed from the list immediately.

---

## Clearing All History

Click the **Clear All** button (broom icon) in the Query History view title bar. A confirmation dialog asks before deleting all records.

---

## Persistence

History is stored in VS Code's `globalState` under the key `beet-data-sql-history`. It persists across VS Code restarts and is not tied to a specific workspace.

The list is capped at **50 entries**. When the limit is reached, the oldest entry is removed before adding a new one (FIFO).

---

## History Record Structure

| Field | Type | Description |
|---|---|---|
| `id` | string | Unix timestamp string used as a unique key |
| `timestamp` | number | Unix timestamp (ms) of execution |
| `profileName` | string | Name of the profile used |
| `sqlSnippet` | string | Truncated SQL for display |
| `fullSql` | string | Complete original SQL |
| `status` | `'success'` \| `'error'` | Execution outcome |
| `duration` | string | Elapsed time in seconds (e.g. `"1.23"`) |
