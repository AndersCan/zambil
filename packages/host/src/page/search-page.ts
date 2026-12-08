import { escapeHtml } from "../inline/escape-html.ts";
import { filterText } from "../search/search-query.ts";

/** One note in the results: `href` is its page; `snippet` is HTML already escaped and marked, or none. */
export interface SearchHit {
  name: string;
  href: string;
  path: string;
  description: string | undefined;
  tags: string[];
  snippet: string | undefined;
}

/** The text that was searched for, the hits to list in order, and how many notes matched in all. */
export interface SearchResults {
  query: string;
  hits: SearchHit[];
  total: number;
}

/** What the results page says about the search syntax, as HTML. */
export const searchHelp =
  '<p class="search-help">Search finds words in note names, aliases, descriptions, tags and text. Put a phrase in <code>"quotes"</code>. Narrow it with <code>tag:</code>, <code>hook:</code>, <code>kind:</code> (note, skill, script or agent) and <code>path:</code>, for example <code>tag:recipe path:cooking</code>.</p>';

/**
 * Body HTML of the search results page. Hit values are escaped; `snippet` is inserted as given, so the
 * caller must have marked it safe. The caller must pass no more hits than `total`.
 */
export function searchPage(results: SearchResults): string {
  if (results.query.trim() === "") {
    return searchHelp;
  }
  if (results.total === 0) {
    return `<p class="search-count">No notes match.</p>\n${searchHelp}`;
  }
  const count = renderCount(results);
  let renderedHits = "";
  for (const hit of results.hits) {
    renderedHits += renderHit(hit);
  }
  return `${count}\n<ol class="notes results" aria-labelledby="search-count">${renderedHits}</ol>`;
}

function renderCount(results: SearchResults): string {
  const countSentence = results.total === 1 ? "1 note matches." : `${results.total} notes match.`;
  const showing =
    results.hits.length < results.total ? ` Showing the first ${results.hits.length}.` : "";
  return `<p class="search-count" id="search-count">${countSentence}${showing}</p>`;
}

function renderHit(hit: SearchHit): string {
  const link = `<a href="${escapeHtml(hit.href)}">${escapeHtml(hit.name)}</a>`;
  const path = ` <span class="path">${escapeHtml(hit.path)}</span>`;
  const description = hit.description
    ? `<p class="description">${escapeHtml(hit.description)}</p>`
    : "";
  const snippet = hit.snippet ? `<p class="snippet">${hit.snippet}</p>` : "";
  const tags = renderTags(hit.tags);
  return `<li>${link}${path}${description}${snippet}${tags}</li>`;
}

function renderTags(tags: string[]): string {
  if (tags.length === 0) {
    return "";
  }
  const links = tags.map(renderTagLink);
  const joinedLinks = links.join(" ");
  return `<p class="tags">${joinedLinks}</p>`;
}

function renderTagLink(tag: string): string {
  const query = encodeURIComponent(filterText("tag", { value: tag }));
  return `<a class="tag" href="/search?q=${escapeHtml(query)}">${escapeHtml(tag)}</a>`;
}
