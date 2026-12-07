/** The CSS of every host page: a readable note column, the agent view beside it, and Obsidian's callouts and tags. */
export const pageStyle = `
:root { color-scheme: light dark; --muted: #8a8a8a; --line: #8884; --accent: #7c5cff; }
body { margin: 0; font: 16px/1.6 system-ui, sans-serif; }
header, main { max-width: 72rem; margin: 0 auto; padding: 0 1.5rem; }
header a { color: inherit; text-decoration: none; }
.note { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 22rem); gap: 2rem; }
aside { border-left: 1px solid var(--line); padding-left: 1.5rem; font-size: 0.9rem; }
aside pre { white-space: pre-wrap; max-height: 60vh; overflow: auto; }
pre { padding: 0.75rem; border-radius: 6px; background: #8881; overflow-x: auto; }
code { font: 0.9em ui-monospace, monospace; }
a.internal-link { color: var(--accent); }
a.is-unresolved { opacity: 0.6; }
.tag { color: var(--accent); background: #7c5cff22; border-radius: 1em; padding: 0 0.5em; }
.callout { border-left: 4px solid var(--accent); background: #8881; padding: 0.25rem 1rem; border-radius: 4px; }
table { border-collapse: collapse; }
th, td { border: 1px solid var(--line); padding: 0.25rem 0.75rem; }
.math { font-family: serif; font-style: italic; }
.question { border: 1px solid var(--line); border-radius: 6px; padding: 0.75rem 1rem; margin: 1rem 0; }
.question label { display: block; }
.recommended { color: var(--muted); }
.problem-error { color: #d33; }
`;
