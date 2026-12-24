# Worklog {{VERSION}}

A local, plain-text journal for projects and tasks. One HTML file, no server, no account. Your data is a folder of Markdown files on your own computer.

中文说明见 [README.zh-CN.md](README.zh-CN.md).

## What’s new in v{{VERSION}}

- **Concepts.** Type `[["` (or `【【`) to link a recurring idea, meeting or document. Each concept has a page with its description and every record that mentions it.
- **Rename from the page title.** Click the title of a project, concept, person or tag page to rename it. Renaming a person or tag updates every record, leaves inline code alone, and undoes in one step.
- **Project pages keep the journal’s indentation** within each day.
- **Scrollbars follow the theme.** The thumb blends with each panel’s background in light and dark modes, with a target contrast of 1.5:1 at rest. It becomes easier to see as the pointer approaches the scrollbar.
- **Concept creation records sit under the text that introduced them.** When you create a concept within a sentence, Worklog adds an indented record below it. Only the name inside the quotes is bold and underlined. Click `← concept first created here 💭` to open the concept page. Existing records keep their positions.
- **Write long notes on a page of their own.** Click a record’s dot, or select it and press `O`. Enter starts a new line and keeps the indent, Tab and Shift+Tab indent whole lines, and `[[`, `@`, `#`, `((` and `/date` work as usual. Press Esc twice to return to the journal. The file format does not change.
- **Long records show their first 10 lines.** Click “… N more lines” to expand one. Settings → Long records sets the number of lines and whether long records start collapsed or expanded.
- **Settings are grouped by what they affect**, with a short note under each one.
- **Project timelines read by day.** On project pages and concept pages, each day is a heading with its weekday (and “3d ago” within a month), and that day’s records are indented beneath it. Click a date to open that day.
- **Copy a project’s timeline.** The copy button on a project or branch page (or `Y`) copies every record, grouped by day, with branch names noted. It pastes as plain text, or with formatting in email and documents; `Shift+Y` copies for Roam.
- The record page uses the same font, size and line spacing as the journal in every theme.

## Getting started

1. [Download Worklog-{{VERSION}}.zip](https://github.com/alai/Worklog/releases/download/v{{VERSION}}/Worklog-{{VERSION}}.zip), unzip it, and open `worklog.min.html` in desktop **Chrome or Edge**. Safari and Firefox cannot read and write local folders, so they are not supported.
2. Click **Choose workspace folder**, select this `Worklog-{{VERSION}}` folder, and allow the browser to view and edit files in it.
3. Start writing. The app creates a `data/` folder on first use and saves each day as one file there, for example `data/2026-11-15.md`.

If Chrome or Edge prompts for folder access again when you open Worklog, click **Reopen**.

## Upgrading

[Download the latest worklog.min.html](https://github.com/alai/Worklog/releases/latest/download/worklog.min.html). Close Worklog, replace your existing `worklog.min.html`, and reopen it in Chrome or Edge. If you use the unminified version, [worklog.html remains available](https://github.com/alai/Worklog/releases/latest/download/worklog.html); replace the matching filename. Both versions use the same data format. Open only one version for a workspace at a time.

**Replace only the HTML file.** Replacing your entire workspace folder can delete your journal, backups and themes. To keep records in a separate folder, choose it under **Settings → Change folder**.

## Optional themes

Worklog starts with **Original**. [Download a single theme or the full collection](https://github.com/alai/Worklog-Themes). Extract the ZIP if needed and save the `.worklog-theme` files in a `themes/` folder inside your workspace.

In **Settings → Appearance → Theme**, click the folder icon and select **Refresh**. Use **Choose folder…** to read themes from another folder. Select a theme to apply it. Themes work offline and are separate from journal backups. To remove a theme, delete its file and refresh. Worklog falls back to Original if the selected theme is missing.

## Try the demo data first

`demo/` holds 60 days of sample records: several projects with branches, to-dos and waiting items.
In the app, go to **Settings → Change folder** and select the `demo` folder. Switch back the same way by selecting `Worklog-{{VERSION}}`.

## Basics

- Click the Journal date or press `D` to jump to a day. Type `/date` while editing to insert a date.
- Every line is a record. Enter adds one, Tab and Shift+Tab change the indent. A record belongs to whatever it is indented under.
- Type `[[` to create or reference a project. Records indented under a project belong to it; top-level records go to the Inbox.
- Type `[["` (or `【【` with a Chinese input method) to create or link a concept. Use it to collect notes about a recurring idea, meeting or document. Add a description below the creation record. Click `← concept first created here 💭` to see every record that mentions the concept.
- Type `((` and a few words to quote another record. The quote always shows the original's current text; click it to jump there. A record that is quoted shows `↩ N` at the end of its line.
- Wrap text in backticks for inline code: `` `git log @Tom` ``. Inside code, `@`, `#`, `((`, `[[` and `/date` are plain text.
- Press `Y` (or the copy button next to the file name) to copy the journal page as text, ready to paste into email or chat. Fold or select first to copy only part of it.
- Deleted something by mistake? `Cmd+Z` (`Ctrl+Z` on Windows) undoes it, `Cmd+Shift+Z` redoes. Deleting also shows an Undo button for a few seconds.
- Dates in your text, such as `2026-12-13`, link to that day; the day's page lists the records that mention it at the bottom.
- Shift+click a date, project, name or tag to open it as a card on the right, so you can keep writing while you look at it.
- Ctrl/Cmd+Enter cycles through none → TODO → WAIT → DOING → DONE. Outside the editor, press `N` on a selected record to mark it DOING. Press `N` again to return it to TODO.
- Tag people with `@name` and categories with `#kind`. Write `@{Li Wei}` when a name contains a space. Typing `@` or `#` suggests names and tags you have already used. Click a tag to list every record that carries it.
- Click the title of a project, concept, person or tag page to rename it. References follow automatically; renaming a person or tag rewrites it in every record (inline code is left alone), and one `Cmd+Z` undoes it.
- Press `?` for the full list of keyboard shortcuts.

Pages in the sidebar: Journal (write day by day), Projects (the lifeline of each project), Working (open DOING, TODO and WAIT items), Inbox (records not filed under a project), Archive (archived projects), Maintenance (format issues and deleted records), Settings.

## About your data

- The files are the only source of truth. You can open and edit them in any text editor; the app picks up the changes the next time it reads them.
- **Automatic backups:** once a day, the first time you open Worklog, all records are packed into one compressed file in `backups/` next to `data/`, for example `backups/2026-11-23.worklog.gz`. The latest 14 are kept. A copy of the latest backup is also kept in the browser.
- **Restoring:** open **Maintenance → Backups** and click **Restore** twice. The current state is backed up first, then every file in the backup is written back. Files that are not in the backup are left alone.
- **Safety check:** if the data folder suddenly has far fewer files than last time, for example because it was replaced by an empty one, Worklog stops, saves nothing, and offers to restore a backup.
- **Manual export:** **Settings → Export backup** saves a backup file to your downloads folder. To move your data to another computer, copy the `data/` folder.
- The app never goes online and uploads nothing. Interface preferences such as theme and fold state are kept in the browser, not in the data files.
- Open a workspace in only one browser tab at a time.

## What is in this folder

| Path | What it is |
|---|---|
| `worklog.min.html` | Standard minified application (recommended) |
| `worklog.html` | Complete, unminified application for debugging or fallback |
| `build-manifest.json` | Build tool versions, artifact sizes and SHA-256 hashes |
| `data/` | Your records. Created by the app on first use, not part of the package |
| `backups/` | Daily backups. Created by the app, not part of the package |
| `themes/` | Optional theme files you install separately |
| `demo/data/` | Sample data, safe to delete |
| `source/` | Full source, fixed build dependencies and regression tests; see `source/README.md` |
| `LICENSE` | Licence |

## Licence

Worklog is released under the MIT License. You may use, modify and redistribute it, including commercially, as long as the copyright notice and the licence text stay with every copy or substantial portion of it. There is no warranty. See `LICENSE`.
