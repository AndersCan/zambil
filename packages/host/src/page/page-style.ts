/** The CSS of every host page: a sidebar with the folder tree, the search box and results, a readable note column, the agent view, folder cards, and Obsidian's callouts and tags. */
export const pageStyle = `
:root {
  color-scheme: light dark;
  --bg: #fbfbfa; --panel: #f3f2ef; --text: #24292f; --muted: #6e7781; --line: #d8dee4;
  --accent: #6d4aff; --accent-soft: #6d4aff1a; --code: #eff1f3; --radius: 8px;
  --field: #7d8590; --mark: #fde68a;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #17181b; --panel: #1e2024; --text: #e6e6e6; --muted: #9aa0a6; --line: #30333a;
    --accent: #a48bff; --accent-soft: #a48bff24; --code: #25282e;
    --field: #6e7681; --mark: #6b5513;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.65 system-ui, -apple-system, "Segoe UI", sans-serif; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.layout { display: grid; grid-template-columns: 17rem minmax(0, 1fr); min-height: 100vh; }
.sidebar { position: sticky; top: 0; height: 100vh; overflow-y: auto; background: var(--panel); border-right: 1px solid var(--line); padding: 1rem 0.75rem; font-size: 0.92rem; }
.brand { display: block; font-weight: 700; font-size: 1.1rem; color: var(--text); padding: 0.25rem 0.5rem 0.75rem; letter-spacing: 0.02em; }
.playground-link, .stats-link { display: block; padding: 0 0.5rem 0.75rem; font-size: 0.9rem; }
@keyframes used-flash { from { background: var(--mark); box-shadow: 0 0 0 4px var(--mark); } to { background: transparent; box-shadow: 0 0 0 0 transparent; } }
.used-flash { animation: used-flash 2.5s ease-out; border-radius: 4px; }
.used-toast { position: fixed; right: 1rem; bottom: 1rem; max-width: 24rem; padding: 0.6rem 0.9rem; border-radius: var(--radius); background: var(--panel); border: 1px solid var(--line); box-shadow: 0 4px 16px #0003; opacity: 0; transform: translateY(0.5rem); transition: opacity 0.2s, transform 0.2s; pointer-events: none; }
.used-toast.shown { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) { .used-flash { animation: none; outline: 2px solid var(--mark); } .used-toast { transition: none; } }
table.stats { border-collapse: collapse; width: 100%; font-size: 0.95rem; }
table.stats th, table.stats td { text-align: left; padding: 0.35rem 0.6rem; border-bottom: 1px solid var(--line); }
table.stats td:nth-child(n+2), table.stats th:nth-child(n+2) { text-align: right; }
.playground { display: grid; gap: 0.5rem; max-width: 48rem; margin-bottom: 1.5rem; }
.playground textarea, .playground input { font: inherit; padding: 0.35rem 0.5rem; }
.playground textarea { min-height: 5rem; }
.playground .buttons { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.playground-turns { padding-left: 1.25rem; }
.playground-turn { margin-bottom: 1.5rem; }
.playground-context { white-space: pre-wrap; background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 0.75rem; max-height: 32rem; overflow: auto; }
.playground-problem { color: var(--muted); }
.content { min-width: 0; padding: 0 2.5rem 4rem; overflow-wrap: anywhere; }
header { border-bottom: 1px solid var(--line); margin-bottom: 1.5rem; }
header h1 { font-size: 1.75rem; margin: 1.5rem 0 0.75rem; line-height: 1.25; }
main { max-width: 76rem; }
.tree ul { list-style: none; margin: 0; padding-left: 0.9rem; }
.tree > ul { padding-left: 0; }
.tree li { margin: 1px 0; }
.tree summary { cursor: pointer; padding: 0.15rem 0.5rem; border-radius: 6px; font-weight: 600; color: var(--text); list-style: none; }
.tree summary::-webkit-details-marker { display: none; }
.tree summary::before { content: "▸"; display: inline-block; width: 1rem; color: var(--muted); transition: transform 0.1s; }
.tree details[open] > summary::before { transform: rotate(90deg); }
.tree summary:hover, .tree .file a:hover { background: var(--accent-soft); text-decoration: none; }
.tree .file a { display: block; padding: 0.15rem 0.5rem 0.15rem 1.5rem; border-radius: 6px; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tree a[aria-current="page"] { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
.crumbs { color: var(--muted); font-size: 0.9rem; margin: 0 0 1.25rem; }
.crumbs [aria-current="page"] { color: var(--text); font-weight: 600; }
.visually-hidden { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.search { display: flex; gap: 0.5rem; max-width: 36rem; margin: 1rem 0 0; }
.search-field { position: relative; flex: 1; min-width: 0; display: flex; }
.search input { flex: 1; min-width: 0; font: inherit; font-size: 0.95rem; color: var(--text); background: var(--bg); border: 1px solid var(--field); border-radius: 6px; padding: 0.35rem 2rem 0.35rem 0.65rem; }
.search input:focus-visible, .search button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.search-key { position: absolute; right: 0.5rem; top: 50%; transform: translateY(-50%); pointer-events: none; font: 0.8rem ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--muted); border: 1px solid var(--line); border-radius: 4px; padding: 0 0.35rem; }
.search input:focus + .search-key, .search input:not(:placeholder-shown) + .search-key { display: none; }
.search button { color: var(--text); background: var(--panel); border: 1px solid var(--field); font-size: 0.95rem; }
.search button:hover { border-color: var(--accent); }
.search-count { color: var(--muted); margin: 0 0 1rem; }
.search-help { color: var(--muted); font-size: 0.9rem; max-width: 46rem; }
.results .path { color: var(--muted); font-size: 0.85rem; margin-left: 0.4rem; }
.results .snippet { margin: 0.3rem 0 0; font-size: 0.92rem; }
mark { background: var(--mark); color: inherit; border-radius: 3px; padding: 0 0.1em; }
a.tag:hover { text-decoration: none; background: var(--accent); color: var(--bg); }
button { font: inherit; cursor: pointer; color: #fff; background: var(--accent); border: 0; border-radius: 6px; padding: 0.3rem 0.9rem; }
.cards { list-style: none; padding: 0; margin: 0 0 2rem; display: grid; grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); gap: 0.75rem; }
.card { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.9rem 1rem; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); color: var(--text); }
.card:hover { border-color: var(--accent); text-decoration: none; }
.card-name { font-weight: 600; }
.card-name::before { content: "📁 " / ""; }
.card-count { color: var(--muted); font-size: 0.85rem; }
.notes { list-style: none; padding: 0; margin: 0; border-top: 1px solid var(--line); }
.notes > li { padding: 0.75rem 0.25rem; border-bottom: 1px solid var(--line); }
.notes > li > a { font-weight: 600; }
.notes .description { margin: 0.2rem 0 0; color: var(--muted); }
.notes .tags { margin: 0.35rem 0 0; }
.note { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 22rem); gap: 2.5rem; align-items: start; }
.note article { max-width: 46rem; min-width: 0; overflow-wrap: anywhere; }
.note article table { display: block; overflow-x: auto; }
.note aside { position: sticky; top: 1rem; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); padding: 0.5rem 1rem 1rem; font-size: 0.85rem; }
.note aside h2 { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin: 1rem 0 0.25rem; }
.note aside pre { white-space: pre-wrap; max-height: 50vh; overflow: auto; }
.note-actions { margin: 0 0 1rem; text-align: right; }
.note-actions a { display: inline-block; border: 1px solid var(--line); border-radius: 6px; padding: 0.2rem 0.8rem; }
.editor textarea { box-sizing: border-box; width: 100%; min-height: 65vh; padding: 0.75rem 1rem; font: 0.92rem/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: var(--radius); resize: vertical; tab-size: 2; }
.editor textarea:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
.editor-actions { display: flex; gap: 1rem; align-items: center; margin: 0.75rem 0 0; }
.new-note label, .rename label { display: block; margin: 0 0 0.75rem; }
.new-note input, .rename input { box-sizing: border-box; display: block; width: 100%; margin-top: 0.25rem; font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--field); border-radius: 6px; padding: 0.35rem 0.65rem; }
.new-note input:focus-visible, .rename input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.new-note textarea { min-height: 40vh; }
.new-note .hook-choices { margin: 0 0 0.75rem; padding: 0.5rem 0.75rem; border: 1px solid var(--line); border-radius: var(--radius); }
.new-note .hook-choices label { display: inline-flex; gap: 0.4rem; align-items: center; margin: 0 1.25rem 0 0; }
.new-note .hook-choices input { display: inline; width: auto; margin: 0; padding: 0; }
.backlinks { margin-top: 2rem; padding-top: 0.5rem; border-top: 1px solid var(--line); }
.backlinks h2 { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin: 0.5rem 0; }
.error { padding: 0.6rem 0.9rem; border-left: 3px solid #d1242f; background: #d1242f14; border-radius: 6px; }
.notice { padding: 0.6rem 0.9rem; border-left: 3px solid #1a7f37; background: #1a7f3714; border-radius: 6px; }
.conflict { margin: 0 0 1rem; }
.diff { white-space: normal; padding: 0.5rem 0; font-size: 0.85rem; max-height: 40vh; overflow: auto; }
.diff span { display: block; padding: 0 1rem; white-space: pre-wrap; }
.diff .removed { background: #d1242f1f; }
.diff .added { background: #1a7f371f; }
article h1, article h2, article h3 { line-height: 1.3; margin: 1.6em 0 0.5em; }
article h2 { border-bottom: 1px solid var(--line); padding-bottom: 0.25rem; }
pre { padding: 0.75rem 1rem; border-radius: var(--radius); background: var(--code); overflow-x: auto; }
code { font: 0.88em ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--code); padding: 0.1em 0.3em; border-radius: 4px; }
pre code { background: none; padding: 0; }
blockquote { margin: 1rem 0; padding: 0.25rem 1rem; border-left: 3px solid var(--line); color: var(--muted); }
a.internal-link { color: var(--accent); }
a.is-unresolved { opacity: 0.6; }
.tag { display: inline-block; color: var(--accent); background: var(--accent-soft); border-radius: 1em; padding: 0 0.6em; font-size: 0.82rem; }
.callout { border-left: 4px solid var(--accent); background: var(--accent-soft); padding: 0.5rem 1rem; border-radius: var(--radius); margin: 1rem 0; }
table { border-collapse: collapse; margin: 1rem 0; }
th, td { border: 1px solid var(--line); padding: 0.35rem 0.75rem; }
th { background: var(--panel); }
.math { font-family: serif; font-style: italic; }
.question { border: 1px solid var(--line); border-radius: var(--radius); padding: 0.75rem 1rem; margin: 1rem 0; background: var(--panel); }
.question label { display: block; }
.recommended { color: var(--muted); }
.problem-error { color: #d33; }
@media (max-width: 60rem) {
  .layout { grid-template-columns: minmax(0, 1fr); }
  .sidebar { order: 2; position: static; height: auto; max-height: none; border-right: 0; border-top: 1px solid var(--line); }
  .content { padding: 0 1rem 3rem; }
  .note { grid-template-columns: minmax(0, 1fr); }
  .note aside { position: static; }
}
`;
