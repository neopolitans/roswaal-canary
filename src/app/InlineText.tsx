/**
 * A line of prose with its inline markup drawn: `code`, **bold**, *italic*
 * and links, as the docs draw them.
 *
 * Node summaries and the engine's summaries both mark code with backticks, and
 * the Inspector and the pickers printed the backticks. They go through the
 * docs' own `parseInline` so the two cannot disagree about what a line says.
 * A link to another docs page opens it in the docs tab; one to the web opens
 * a new tab.
 */

import { type Inline, isPageLink, parseInline } from "../core/docs/markup.js";
import { pageHref, pageTarget } from "./pages.js";

function Run({ run }: { run: Inline }) {
	switch (run.t) {
		case "text":
			return <>{run.text}</>;
		case "code":
			return <code>{run.text}</code>;
		case "strong":
			return <strong>{run.text}</strong>;
		case "em":
			return <em>{run.text}</em>;
		case "link":
			return isPageLink(run.href) ? (
				<a href={pageHref("docs", run.href)} target={pageTarget("docs")}>
					{run.text}
				</a>
			) : (
				<a href={run.href} target="_blank" rel="noreferrer noopener">
					{run.text}
				</a>
			);
	}
}

export function InlineText({ text }: { text: string }) {
	return (
		<>
			{parseInline(text).map((run, i) => (
				<Run key={i} run={run} />
			))}
		</>
	);
}
