/** Where the theme editor stands, over whichever page is open: loaded once there is a theme to edit. */

import { lazy, Suspense } from "react";

import { useThemeEditing } from "./themeEditing.js";

const ThemeEditor = lazy(async () => ({
	default: (await import("./ThemeEditor.jsx")).ThemeEditor,
}));

export function ThemeEditorHost() {
	const editing = useThemeEditing();
	return (
		editing && (
			<Suspense>
				<ThemeEditor key={editing.id} editing={editing} />
			</Suspense>
		)
	);
}
