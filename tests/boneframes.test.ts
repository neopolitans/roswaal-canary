/**
 * What is in a chain of Bones: an Attachment, a beam, a ParticleEmitter, a
 * Fire and a light stand where the whole chain puts them, as each Bone's
 * frame is in the one it is in.
 */

import { describe, expect, it } from "vitest";
import type { Prop, PropType, RbxInstance } from "../src/core/rbx/dom.js";
import { attachmentFrame, sceneEffects } from "../src/extensions/placeEditor/core/effects.js";
import { lightOf, lightPart } from "../src/extensions/placeEditor/core/scene.js";

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** A quarter turn round Z: its X is the world's Y. */
const UPWARD = [0, -1, 0, 1, 0, 0, 0, 0, 1];
type Props = Record<string, [PropType, unknown]>;

function make(className: string, props: Props = {}, children: RbxInstance[] = []): RbxInstance {
	const inst: RbxInstance = {
		className,
		name: className,
		parent: null,
		children,
		service: false,
		props: new Map(
			Object.entries(props).map(([k, [type, value]]): [string, Prop] => [k, { type, value }]),
		),
	};
	for (const c of children) c.parent = inst;
	return inst;
}
const at = (
	className: string,
	position: number[],
	children: RbxInstance[] = [],
	rotation = IDENTITY,
) => make(className, { CFrame: ["CFrame", { position, rotation }] }, children);

/** A mesh at 10, 5, 0 with `last` at the end of two Bones: one turned upward, and one 2 along that. */
function rig(last: RbxInstance) {
	const inner = at("Bone", [2, 0, 0], [last]);
	const mesh = make(
		"MeshPart",
		{
			CFrame: ["CFrame", { position: [10, 5, 0], rotation: IDENTITY }],
			size: ["Vector3", [1, 4, 1]],
		},
		[at("Bone", [0, 1, 0], [inner], UPWARD)],
	);
	return { mesh, inner };
}
const close = (a: readonly number[] | undefined, b: number[]) => {
	expect(a).toHaveLength(b.length);
	for (const [i, v] of b.entries()) expect(a?.[i]).toBeCloseTo(v, 6);
};

describe("What is in a chain of Bones", () => {
	it("puts an Attachment, and each Bone, where the chain does", () => {
		const tip = at("Attachment", [0.5, 0, 0]);
		const { inner } = rig(tip);
		close(attachmentFrame(inner)?.position, [10, 8, 0]);
		close(attachmentFrame(tip)?.position, [10, 8.5, 0]);
		close(attachmentFrame(tip)?.rotation, UPWARD);
	});

	it("puts a beam's ends, particles and a Fire there", () => {
		const a0 = at("Attachment", [0, 0, 0]);
		const { mesh, inner } = rig(a0);
		const a1 = at("Attachment", [1, 0, 0]);
		const emitter = make("ParticleEmitter");
		const fire = make("Fire");
		for (const one of [a1, emitter, fire]) {
			one.parent = inner;
			inner.children.push(one);
		}
		const beam = make("Beam", { Attachment0: ["Ref", a0], Attachment1: ["Ref", a1] });
		const ids = new Map<RbxInstance, number>();
		const { beams, emitters } = sceneEffects(make("Workspace", {}, [mesh, beam]), (inst) => {
			if (!ids.has(inst)) ids.set(inst, ids.size + 1);
			return ids.get(inst);
		});
		expect(beams).toHaveLength(1);
		const words = JSON.stringify(beams[0]);
		expect(words).toContain("[10,8,0]");
		expect(words).toContain("[10,9,0]");
		expect(emitters.length).toBeGreaterThan(1);
		for (const { frame } of emitters) close(frame.position, [10, 8, 0]);
	});

	it("lights from there, and from the part where a light is in that", () => {
		const light = make("PointLight");
		const { mesh, inner } = rig(light);
		expect(lightPart(light)).toBe(mesh);
		close(lightOf(light)?.slice(0, 3), [10, 8, 0]);
		inner.children = [];
		mesh.children.push(light);
		light.parent = mesh;
		close(lightOf(light)?.slice(0, 3), [10, 5, 0]);
	});
});
