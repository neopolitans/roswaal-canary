/**
 * Settings › Benchmark, a page of its own since 1.1.0-canary.119: Roswaal
 * Benchmark 5, run at the view's settings, every quality level, a switch on
 * and off or each render scale, and two results compared. Actions rather
 * than settings, so drawn here rather than declared.
 */

import { useState } from "react";

import { useExtension, writeExtension } from "../../../app/extensionSettings.js";
import { Group, Row, rowOf } from "../../../app/settingsParts.jsx";
import { RELEASES } from "../../../core/docs/releases.js";
import { CompareView, readResultFiles } from "../app/benchmark/CompareView.jsx";
import type { BenchmarkResult } from "../app/benchmark/result.js";
import { FileButton } from "../app/FileButton.jsx";
import { saveFile } from "../app/saveFile.js";
import { FEATURES } from "../app/viewport/renderFeatures.js";
import { setTwiceWanted, startBenchmark, twiceWanted } from "../benchmarkEvent.js";
import { PLACE_EDITOR } from "../manifest.js";
import { applyProfile, profileFileName, profileOf } from "../settingsProfile.js";
import { BENCHMARK } from "./ownWords.js";

export function BenchmarkSection() {
	const [twice, setTwice] = useState(twiceWanted);
	const [abKey, setAbKey] = useState("occlusionCulling");
	const [pair, setPair] = useState<[BenchmarkResult, BenchmarkResult] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const ext = useExtension(PLACE_EDITOR);
	const [profileSaid, setProfileSaid] = useState<string | null>(null);
	return (
		<>
			<Group title="Run">
				<Row {...rowOf("benchmarkRun", BENCHMARK.benchmarkRun)}>
					<button type="button" className="tb" onClick={() => startBenchmark("current")}>
						Current settings
					</button>
					<button type="button" className="tb" onClick={() => startBenchmark("sweep")}>
						Full sweep
					</button>
				</Row>
				<Row {...rowOf("benchmarkSmoothness", BENCHMARK.benchmarkSmoothness)}>
					<button type="button" className="tb" onClick={() => startBenchmark("smooth", 1)}>
						Run Smoothness
					</button>
				</Row>
				<Row {...rowOf("benchmarkSwitch", BENCHMARK.benchmarkSwitch)}>
					<select
						className="tb"
						value={abKey}
						aria-label="The switch to measure"
						onChange={(e) => setAbKey(e.target.value)}
					>
						{FEATURES.map((f) => (
							<option key={f.key} value={f.key}>
								{f.label}
							</option>
						))}
					</select>
					<button type="button" className="tb" onClick={() => startBenchmark("ab", 1, abKey)}>
						Run A/B
					</button>
				</Row>
				<Row {...rowOf("benchmarkPixels", BENCHMARK.benchmarkPixels)}>
					<button type="button" className="tb" onClick={() => startBenchmark("pixels", 1)}>
						Run Pixel cost
					</button>
				</Row>
				<Row {...rowOf("benchmarkWarm", BENCHMARK.benchmarkWarm)}>
					<button
						type="button"
						className={twice ? "tb primary" : "tb"}
						aria-pressed={twice}
						onClick={() => {
							setTwiceWanted(!twice);
							setTwice(!twice);
						}}
					>
						{twice ? "On" : "Off"}
					</button>
				</Row>
			</Group>
			<Group title="Results">
				<Row {...rowOf("benchmarkCompare", BENCHMARK.benchmarkCompare)}>
					<FileButton
						label="Choose two files…"
						accept=".json,application/json"
						multiple
						onFiles={async (files) => {
							const read = await readResultFiles(files);
							if (read.error) {
								setError(read.error);
								return;
							}
							if (read.runs.length !== 2) {
								setError("Choose two results files.");
								return;
							}
							setError(null);
							setPair([read.runs[0], read.runs[1]]);
						}}
					/>
				</Row>
				{error && <p className="settings-note">{error}</p>}
				{pair && <CompareView before={pair[0]} after={pair[1]} />}
			</Group>
			<Group title="Settings profile">
				<Row {...rowOf("profileImport", BENCHMARK.profileImport)}>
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
				<Row {...rowOf("profileExport", BENCHMARK.profileExport)}>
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
						Export
					</button>
				</Row>
				{profileSaid && <p className="settings-note">{profileSaid}</p>}
			</Group>
		</>
	);
}
