# Results Panel & Export

---

## Results Panel

Query results are displayed in the **SQL Query Results** panel in the VS Code bottom panel area (same area as the Terminal). The panel opens and focuses automatically when a query completes or fails.

### States

| State | Display |
|---|---|
| Ready | "Ready to execute SQL..." placeholder |
| Executing | Centered progress spinner with "Executing query..." label |
| Success | Paginated results table with toolbar |
| Error | Red error card with profile name, error message, and Copy Error button |

---

## Results Table

When a query returns rows, the results are rendered in an interactive HTML table built with [Tabulator](https://tabulator.info/) (loaded from CDN via the webview). Features include:

- **Column headers** derived from the first result row's keys
- **Pagination** — rows are split into pages for performance with large result sets
- **Execution metadata** — row count and elapsed time shown in the toolbar

### Toolbar Actions

| Button | Action |
|---|---|
| **Export XLSX** | Save results as an Excel workbook (`.xlsx`) |
| **Export CSV** | Save results as a CSV file |
| **Copy JSON** | Copy the full result set as a formatted JSON array to the clipboard |

---

## Exporting to Excel (XLSX)

1. After a successful query, click **Export XLSX** in the results toolbar.
2. A save dialog opens with `results.xlsx` as the default filename.
3. The extension writes an Excel workbook using [ExcelJS](https://github.com/exceljs/exceljs):
   - A single worksheet named **Results**
   - Column headers from the result set keys, each with a default width of 20
   - One row per result record

---

## Exporting to CSV

1. Click **Export CSV** in the results toolbar.
2. A save dialog opens with `results.csv` as the default filename.
3. ExcelJS writes the data in CSV format using the same column/row structure as the Excel export.

---

## Copying as JSON

Click **Copy JSON** to copy the entire result set (as a pretty-printed JSON array) to the clipboard. A notification confirms the copy.

---

## Error Display

When a query fails, the Results panel shows:

- The profile name that was used
- The full error message in a `<pre>` block (preserving whitespace and newlines)
- A **Copy Error** button that copies the error text to the clipboard

The error is also logged to the **Beet SQL Output** output channel.
