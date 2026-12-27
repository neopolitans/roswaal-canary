/**
 * Settings › Place Editor › Benchmark: Roswaal Benchmark 5, run at the view's
 * settings, every quality level, a switch on and off or each render scale, and
 * two results compared. Actions rather than settings, so drawn here rather
 * than declared.
 */

import { useState } from "react";
import { noteChanged } from "../../../app/settingsChanged.js";
import { Row, rowOf } from "../../../app/settingsParts.jsx";
import { CompareView, readResultFiles } from "../app/benchmark/CompareView.jsx";
import type { BenchmarkResult } from "../app/benchmark/result.js";
import { FileButton } from "../app/FileButton.jsx";
import { FEATURES } from "../app/viewport/renderFeatures.js";
import { setTwiceWanted, startBenchmark, twiceWanted } from "../benchmarkEvent.js";
import { BENCHMARK } from "./ownWords.js";

export function BenchmarkRun() {
	const [twice, setTwice] = useState(twiceWanted);
	const [abKey, setAbKey] = useState("occlusionCulling");
	return (
		<>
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
						noteChanged("benchmarkWarm");
					}}
				>
					{twice ? "On" : "Off"}
				</button>
			</Row>
		</>
	);
}

export function BenchmarkCompare() {
	const [pair, setPair] = useState<[BenchmarkResult, BenchmarkResult] | null>(null);
	const [error, setError] = useState<string | null>(null);
	return (
		<>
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
		</>
	);
}
