/** The colours used last, as dots. */

import type { Dye } from "./parts.js";

/** Colours used before, each taken again with a press. */
export const Dyes = ({ last }: { last: readonly Dye[] }) =>
	last.length > 0 && (
		<span className="vp-dyes-in">
			{last.map(({ key, paint, take }) => (
				<button
					key={key}
					type="button"
					className="vp-dot"
					title="Used before"
					data-name="Used before"
					aria-label={`Colour used before, ${key}`}
					onClick={take}
				>
					<i style={{ background: paint }} />
				</button>
			))}
		</span>
	);
