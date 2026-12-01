/**
 * The Profiler's camera and results files (1.1.0-canary.156): a pose read
 * from what reports and the view's corner say, and a profile saved and read
 * back whole.
 */

import { describe, expect, it } from "vitest";
import {
	type CameraPose,
	type ProfileResult,
	parseCameraPose,
	poseFromEyeAt,
	poseText,
	profileFileName,
	profileJson,
	profilePose,
	profileReport,
	readProfileFile,
	STAGE_LABELS,
	STAGES,
} from "../src/extensions/placeEditor/app/viewport/profile.js";

const close = (a: CameraPose, b: CameraPose, digits = 1) => {
	a.position.forEach((v, i) => expect(v).toBeCloseTo(b.position[i], digits));
	a.rotation.forEach((v, i) => expect(v).toBeCloseTo(b.rotation[i], digits));
	expect(a.orbit).toBeCloseTo(b.orbit, digits);
};

describe("camera poses", () => {
	it("reads a report's camera line, as Copy report writes it", () => {
		expect(
			parseCameraPose(
				"Camera: position 4549.6, 4386.1, 4485.6; rotation X -24.1°, Y 45.8°; 60.0 studs from what it orbits",
			),
		).toEqual({ position: [4549.6, 4386.1, 4485.6], rotation: [-24.1, 45.8], orbit: 60 });
	});

	it("reads the view's corner, rotation first, taking the orbit given", () => {
		expect(parseCameraPose("X -24.1°  Y 45.8°  Z 0.0°\n4549.6, 4386.1, 4485.6", 30)).toEqual({
			position: [4549.6, 4386.1, 4485.6],
			rotation: [-24.1, 45.8],
			orbit: 30,
		});
	});

	it("reads an older profile's eye and target", () => {
		const pose = parseCameraPose("Camera: eye (0, 10, 10) · looking at (0, 0, 0) · 14.1 studs out");
		expect(pose).not.toBeNull();
		close(pose as CameraPose, {
			position: [0, 10, 10],
			rotation: [-45, 0],
			orbit: Math.hypot(10, 10),
		});
	});

	it("says nothing for text that holds no camera", () => {
		expect(parseCameraPose("Level 21, Native")).toBeNull();
		expect(parseCameraPose("")).toBeNull();
	});

	it("wraps a turn past 180 degrees", () => {
		expect(parseCameraPose("position 0, 0, 0; rotation X 0°, Y 270°")?.rotation[1]).toBe(-90);
	});

	it("reads back what it writes", () => {
		const pose = poseFromEyeAt([12.3, 40, -7.5], [2, 5, 30]);
		close(parseCameraPose(poseText(pose)) as CameraPose, pose);
	});

	it("looks down -Z with no turn, as Roblox's camera does", () => {
		const pose = poseFromEyeAt([0, 0, 10], [0, 0, 0]);
		expect(pose.rotation[0]).toBeCloseTo(0);
		expect(pose.rotation[1]).toBeCloseTo(0);
	});
});

const RESULT: ProfileResult = {
	facts: {
		renderer: "WebGPU",
		gpu: "apple",
		gpuTimers: false,
		canvas: { width: 2732, height: 1876 },
		css: { width: 1366, height: 938 },
		pixelRatio: 2,
		samples: 1,
		frameRate: "vsync",
		renderScale: "Native",
		depthPath: "lean",
		quality: "Level 21",
		antialias: "Off",
		camera: "position 1.0, 2.0, 3.0; rotation X -10.0°, Y 20.0°; 60.0 studs from what it orbits",
		pose: { position: [1, 2, 3], rotation: [-10, 20], orbit: 60 },
		takenAt: "2026-12-01T13:40:12.000Z",
		draws: 189,
		instances: 17856,
		triangles: 400932,
		beams: 5,
		particles: 0,
		userAgent: "Test",
		version: "1.1.0-canary.156",
	},
	baseline: { label: "On screen", median: 16.7, p95: 18 },
	frame: { label: "One frame", median: 14, p95: 16, gpuMs: Number.NaN },
	stages: [{ stage: "place", frames: 90, median: 12, p95: 14 }],
	stageTotal: { median: 14, p95: 16 },
	gpuStages: [],
	gpuStageTotal: { median: Number.NaN, p95: Number.NaN },
	stageFrames: 90,
	base: [{ label: "Parts' depth only", median: Number.NaN, p95: Number.NaN }],
	asSet: null,
	without: [],
	steps: [{ label: "Parts, nothing else", median: 8, p95: 9 }],
	resolution: [{ label: "100%", median: 14, p95: 16 }],
	antialias: [],
	moving: [],
	precision: [],
	depthPath: [],
	quality: [],
	clock: 1,
};

describe("results files", () => {
	it("reads back exactly what it saved, what was not measured included", () => {
		const read = readProfileFile(profileJson(RESULT));
		expect("result" in read).toBe(true);
		const result = (read as { result: ProfileResult }).result;
		expect(result).toEqual(RESULT);
		expect(result.base[0].median).toBeNaN();
		expect(profileReport(result)).toBe(profileReport(RESULT));
	});

	it("says in its report the switches and settings it was taken with", () => {
		const report = profileReport({
			...RESULT,
			facts: {
				...RESULT.facts,
				switches: ["Sun shadows off"],
				settings: { "Light object grid": "4", "Light objects resolution": "full" },
			},
		});
		expect(report).toContain("Switches changed from the level: Sun shadows off");
		expect(report).toContain("Settings: Light object grid 4; Light objects resolution full");
		expect(profileReport(RESULT)).not.toContain("Switches changed");
	});

	it("names the half-size light pass as a stage of its own", () => {
		expect(STAGES.indexOf("lamps")).toBeLessThan(STAGES.indexOf("glowSources"));
		expect(STAGE_LABELS.lamps).toBe("Half-size lights");
	});

	it("is named for its renderer and when it was taken", () => {
		expect(profileFileName(RESULT)).toBe("roswaal-profile-webgpu-2026-12-01T13-40-12.json");
	});

	it("gives a loaded profile's camera, from its line where it has no numbers", () => {
		expect(profilePose(RESULT)).toEqual(RESULT.facts.pose);
		const { pose: _, ...older } = RESULT.facts;
		expect(profilePose({ ...RESULT, facts: older })).toEqual(RESULT.facts.pose);
	});

	it("fills lists an older file has no room for", () => {
		const { quality: _q, moving: _m, ...older } = RESULT;
		const read = readProfileFile(
			JSON.stringify({ kind: "roswaal-profile", format: 1, result: older }),
		);
		const result = (read as { result: ProfileResult }).result;
		expect(result.quality).toEqual([]);
		expect(result.moving).toEqual([]);
	});

	it("says what a file is when it is not a profile", () => {
		expect(readProfileFile("{")).toEqual({ error: "It is not JSON." });
		expect(readProfileFile('{"benchmark": 5, "levels": []}')).toEqual({
			error: "It is a Benchmark's results, not a profile's.",
		});
		expect(readProfileFile("{}")).toEqual({ error: "It is not a Roswaal profile." });
		expect(readProfileFile('{"kind": "roswaal-settings-profile", "values": {}}')).toEqual({
			error: "It is a settings profile: import it from Settings › Benchmark.",
		});
		expect(readProfileFile('{"kind": "roswaal-profile", "result": {}}')).toEqual({
			error: "The profile in it is not whole.",
		});
	});
});
