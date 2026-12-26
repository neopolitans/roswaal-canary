/**
 * The documentation's search ranking: the one every search box uses — the
 * editor's palette, the published site's sidebar and its palette.
 *
 * Imports nothing, so the published site can bundle it on its own. The index
 * it ranks is built by `searchIndex.ts`.
 */

export interface SearchEntry {
	slug: string;
	title: string;
	summary: string;
	section: string;
	/** Everything on the page, lowercased, for substring matching. */
	body: string;
	nodeId?: string;
	/**
	 * A record of what changed -- a minor version's release notes -- rather
	 * than a page that explains something. Found by name as any page is, and
	 * ranked below the explanation when both only mention what was typed:
	 * somebody searching "node design" wants the page about it, not every
	 * version that touched it.
	 */
	record?: boolean;
}

/**
 * Ranked matches for a query.
 *
 * The same shape of scoring as the node palette, and for the same reason: a
 * title you half-remember should beat a page that merely mentions the word.
 * Searching the docs for "branch" must find the Branch node, not the six guide
 * paragraphs that use the word in passing.
 */
export function searchDocs(index: SearchEntry[], query: string, limit = 20): SearchEntry[] {
	return rankDocs(index, query, limit).map((hit) => hit.entry);
}

/** A hit and what it scored, for a caller that wants to say *why* it matched. */
export interface DocsHit {
	entry: SearchEntry;
	score: number;
	/**
	 * The query is in this page's name — its title, or the id of the node it
	 * documents — rather than somewhere in its prose.
	 *
	 * The palette splits on it: a page called what you typed is a different kind
	 * of answer from a page that mentions it once, and a list that runs the two
	 * together makes you read all of it to find that out.
	 */
	named: boolean;
}

/** The lowest score a match on the name can produce. See `scoreEntry`. */
const NAME_MATCH = 40;

/** Words that say nothing of what is looked for. */
const IDLE = new Set(
	"a an and are can do does for from get how i in is it its make me my of on or the to use what when where which who why with you your".split(
		" ",
	),
);

/** The words of a query that say something, or all of them where none does. */
function wordsOf(q: string): string[] {
	const all = q.split(/[^\p{L}\p{N}_.]+/u).filter(Boolean);
	const telling = all.filter((word) => !IDLE.has(word));
	return [...new Set(telling.length > 0 ? telling : all)];
}

/** `word` as it is looked for: "touched" and "keys" also find "touch" and "key". */
const stemOf = (word: string): string => {
	const stem = word.replace(/(?:ing|ed|es|s)$/, "");
	return stem.length >= 3 ? stem : word;
};

export function rankDocs(index: SearchEntry[], query: string, limit = 20): DocsHit[] {
	const q = query.trim().toLowerCase();
	if (q === "") return [];
	const words = wordsOf(q);
	const found = index.map((entry) => {
		const exact = scoreEntry(entry, q);
		const { score, missed } = scoreWords(entry, words);
		return exact >= score ? { entry, score: exact, missed: 0 } : { entry, score, missed };
	});
	// A page without one of the words only where no page has them all.
	const least = Math.min(...found.filter((x) => x.score > 0).map((x) => x.missed));
	return found
		.filter((x) => x.score > 0 && x.missed === least)
		.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title))
		.slice(0, limit)
		.map(({ entry, score }) => ({ entry, score, named: score >= NAME_MATCH }));
}

/** A page of the technical site, whose address begins so. */
const isTechnical = ({ slug }: SearchEntry): boolean => /^technical(?:\/|-|$)/.test(slug);

/** What a mention counts on a page that explains nothing: a record, or the technical site's. */
const quiet = (entry: SearchEntry): number => (entry.record || isTechnical(entry) ? 0.5 : 1);

/** How much of a page is about `text`: 0 for one mention in a long one, 1 for one full of it. */
function share(body: string, text: string): number {
	let many = 0;
	for (let at = body.indexOf(text); at >= 0 && many < 40; at = body.indexOf(text, at + text.length))
		many++;
	return Math.min(1, many / Math.sqrt(body.length / 40 + 1));
}

function scoreEntry(entry: SearchEntry, q: string): number {
	const title = entry.title.toLowerCase();
	if (title === q) return 120;
	if (title.startsWith(q)) return 100;
	if (title.includes(q)) return 60;
	if (entry.nodeId?.toLowerCase().includes(q)) return 40;
	if (entry.summary.toLowerCase().includes(q)) return 25 * quiet(entry);
	if (entry.body.includes(q)) return (10 + 9 * share(entry.body, q)) * quiet(entry);
	return 0;
}

/** Each word looked for by itself, in any order, and how many of them are nowhere on the page. */
function scoreWords(
	entry: SearchEntry,
	words: readonly string[],
): { score: number; missed: number } {
	const title = entry.title.toLowerCase();
	const summary = entry.summary.toLowerCase();
	const nodeId = entry.nodeId?.toLowerCase() ?? "";
	let sum = 0;
	let titled = 0;
	let missed = 0;
	for (const word of words) {
		const stem = stemOf(word);
		if (title.includes(stem)) {
			titled++;
			sum += 24;
		} else if (nodeId.includes(stem)) sum += 18;
		else if (summary.includes(stem)) sum += 14;
		else if (entry.body.includes(stem)) sum += 4 + 6 * share(entry.body, stem);
		else missed++;
	}
	if (missed === words.length) return { score: 0, missed };
	// Each of its words in the name is nearly the name itself.
	if (titled === words.length && words.length > 1) return { score: 50, missed };
	return { score: (sum / words.length) * quiet(entry), missed };
}
