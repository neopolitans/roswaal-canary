import { useRef } from "react";

/**
 * An instance's name, typed over: in its DataModel row, or over the 3D view. Enter or leaving it gives `onDone` what
 * was typed; Escape gives it null, and the name stays.
 */
export function RenameField({
	name,
	onDone,
}: {
	name: string;
	onDone: (typed: string | null) => void;
}) {
	// Enter and Escape take the field away, and its blur follows: the first is the answer.
	const done = useRef(false);
	const finish = (typed: string | null) => {
		if (done.current) return;
		done.current = true;
		onDone(typed);
	};
	// The row's own clicks pick it, open Properties and its menu: not from its field.
	const own = (e: { stopPropagation: () => void }) => e.stopPropagation();
	return (
		<input
			className="tb place-rename"
			autoFocus
			defaultValue={name}
			spellCheck={false}
			aria-label={`Rename ${name}`}
			onFocus={(e) => e.currentTarget.select()}
			onClick={own}
			onDoubleClick={own}
			onContextMenu={own}
			onKeyDown={(e) => {
				if (e.key !== "Enter" && e.key !== "Escape") return;
				// Neither is anything else's while a name is typed.
				e.stopPropagation();
				finish(e.key === "Enter" ? e.currentTarget.value : null);
			}}
			onBlur={(e) => finish(e.currentTarget.value)}
		/>
	);
}
