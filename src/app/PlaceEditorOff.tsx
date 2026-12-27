/**
 * What a place's tab shows when the place is not drawn in 3D: a moment while
 * the editor for it loads, or, with Settings › Place Editor › Graphics › Show
 * places in 3D off, that it is and how to have it on. The place itself is
 * still in the DataModel tree and Properties either way.
 */

export function PlaceEditorOff({ loading, onTurnOn }: { loading: boolean; onTurnOn: () => void }) {
	if (loading) {
		return (
			<div className="placeholder">
				<p>Loading the place editor…</p>
			</div>
		);
	}
	return (
		<div className="placeholder">
			<h1>Places are not shown in 3D</h1>
			<p>
				The 3D view is not loaded, to save memory. The place's instances are still in the DataModel
				tree, and you can edit them in Properties.
			</p>
			<p>
				<button type="button" className="tb primary" onClick={onTurnOn}>
					Show places in 3D
				</button>
			</p>
		</div>
	);
}
