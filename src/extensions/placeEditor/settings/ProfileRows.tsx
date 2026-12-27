/** Settings › Place Editor › Graphics › Keep or Send These Settings: the Graphics settings as a file, and from one. */

import { useState } from "react";
import { useExtension, writeExtension } from "../../../app/extensionSettings.js";
import { Row, rowOf } from "../../../app/settingsParts.jsx";
import { RELEASES } from "../../../core/docs/releases.js";
import { FileButton } from "../app/FileButton.jsx";
import { saveFile } from "../app/saveFile.js";
import { PLACE_EDITOR } from "../manifest.js";
import { applyProfile, profileFileName, profileOf } from "../settingsProfile.js";
import { GRAPHICS } from "./ownWords.js";

export function ProfileRows() {
	const ext = useExtension(PLACE_EDITOR);
	const [profileSaid, setProfileSaid] = useState<string | null>(null);
	return (
		<>
			<Row {...rowOf("profileImport", GRAPHICS.profileImport)}>
				<FileButton
					label="Choose a file…"
					accept=".json,application/json"
					onFiles={async ([file]) => {
						const read = applyProfile(PLACE_EDITOR, ext, await file.text());
						if (!read.ok) {
							setProfileSaid(read.error);
							return;
						}
						writeExtension(PLACE_EDITOR, read.state);
						const named = read.name ? `“${read.name}”` : "the profile";
						const count = `${read.applied.length} setting${read.applied.length === 1 ? "" : "s"}`;
						setProfileSaid(
							`Imported ${named}: ${count}.${read.left.length > 0 ? ` Left out, as this version does not offer them: ${read.left.join(", ")}.` : ""}`,
						);
					}}
				/>
			</Row>
			<Row {...rowOf("profileExport", GRAPHICS.profileExport)}>
				<button
					type="button"
					className="tb"
					onClick={() => {
						const profile = profileOf(
							PLACE_EDITOR,
							ext,
							RELEASES[0]?.version ?? "",
							new Date().toISOString(),
						);
						void saveFile(profileFileName(profile), `${JSON.stringify(profile, null, "\t")}\n`);
					}}
				>
					Save…
				</button>
			</Row>
			{profileSaid && <p className="settings-note">{profileSaid}</p>}
		</>
	);
}
