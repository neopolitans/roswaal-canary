/**
 * The 1.2.0 DataModel panel in a project with no place yet: what to do about
 * it, as two buttons, rather than an empty tree.
 */

import { Icon } from "./icons.jsx";

export function DataModelEmpty({
	onAdd,
}: {
	/** Add Place's ways: a place file from this device, or a new baseplate. */
	onAdd: (how: "import" | "new") => void;
}) {
	return (
		<div className="datamodel-empty">
			<span className="datamodel-empty-icon">
				<Icon name="instance" size={28} />
			</span>
			<p className="datamodel-empty-title">No place in this project yet</p>
			<p className="datamodel-empty-text">Add a place file from your files, or start a new one.</p>
			<span className="datamodel-empty-actions">
				<button type="button" className="tb with-icon" onClick={() => onAdd("import")}>
					<Icon name="folderOpen" size={15} />
					Add a place file…
				</button>
				<button type="button" className="tb primary with-icon" onClick={() => onAdd("new")}>
					<Icon name="plus" size={15} />
					Start from a baseplate
				</button>
			</span>
		</div>
	);
}
