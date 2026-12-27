/**
 * Settings › Place Editor › Graphics › Renderer and Shaders: whether an update
 * changed the shaders, and building them for every quality level ahead, so
 * changing level later waits for none. See shaderEvent.ts.
 */

import { useEffect, useState } from "react";

import { noteChanged } from "../../../app/settingsChanged.js";
import { Row, rowOf, Toggle } from "../../../app/settingsParts.jsx";
import {
	askBuildShaders,
	autoBuildWanted,
	readShaderRecord,
	SHADER_STATUS_EVENT,
	type ShaderProgress,
	setAutoBuild,
} from "../shaderEvent.js";
import { GRAPHICS } from "./ownWords.js";

const seconds = (ms: number) => `${Math.max(1, Math.round(ms / 1000))} s`;

/** What the record says, in a line. */
function recordText(): string {
	const r = readShaderRecord();
	if (!r) return "Not started in this browser yet.";
	// Said in words: the fingerprint itself (r.current) means nothing to a reader.
	const changed = r.previous ? "Changed by the last update" : "New to this browser";
	const built =
		r.built === r.current
			? `built for every quality level${r.builtMs ? ` in ${seconds(r.builtMs)}` : ""}`
			: "not yet built for every quality level";
	return `${changed}, ${built}.`;
}

function progressText(p: ShaderProgress): string {
	switch (p.state) {
		case "building":
			return `Building: ${p.done ?? 0} of ${p.of ?? 0}`;
		case "built":
			return `Built ${p.of ?? 0} pipelines in ${seconds(p.ms ?? 0)}.`;
		case "failed":
			return `The build stopped: ${p.message ?? "no reason given"}.`;
		case "no-view":
			return "Open a place to build its shaders.";
		case "webgl2":
			return "WebGL2 builds its shaders as it draws: there is nothing to build ahead.";
	}
}

export function ShaderRows() {
	const [auto, setAuto] = useState(autoBuildWanted);
	const [progress, setProgress] = useState<ShaderProgress | null>(null);
	const [record, setRecord] = useState(recordText);
	useEffect(() => {
		const heard = (e: Event) => {
			const p = (e as CustomEvent<ShaderProgress>).detail;
			setProgress(p);
			if (p.state === "built") setRecord(recordText());
		};
		window.addEventListener(SHADER_STATUS_EVENT, heard);
		return () => window.removeEventListener(SHADER_STATUS_EVENT, heard);
	}, []);
	const building = progress?.state === "building";
	return (
		<>
			<Row {...rowOf("shadersAhead", GRAPHICS.shadersAhead)}>
				<Toggle
					on={auto}
					onChange={(on) => {
						setAutoBuild(on);
						setAuto(on);
						noteChanged("shadersAhead");
					}}
					label={auto ? "Built ahead" : "When first needed"}
				/>
			</Row>
			{/* The state is the line under the row's name, so the control holds
			    the button alone: beside a wrapped note, the control stretched the
			    button to the note's height. */}
			<Row
				{...rowOf("shadersNow", GRAPHICS.shadersNow)}
				help={progress ? progressText(progress) : record}
			>
				<button type="button" className="tb" disabled={building} onClick={() => askBuildShaders()}>
					{building ? "Building…" : "Build now"}
				</button>
			</Row>
		</>
	);
}
