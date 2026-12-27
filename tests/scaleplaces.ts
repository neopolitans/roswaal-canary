/** A place to scale Models in: a jointed rig in a Model, in a Model, beside another. */

import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { CFrameValue, Prop, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";

const utf8 = new TextEncoder();
const SQUARE = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** A quarter turn about Y. */
const TURNED = [0, 0, 1, 0, 1, 0, -1, 0, 0];
const at = (position: number[], rotation = SQUARE): CFrameValue =>
	({ position, rotation }) as CFrameValue;
const cf = (position: number[], rotation = SQUARE): Prop => ({
	type: "CFrame",
	value: at(position, rotation),
});

/**
 * A rig in a Model of its own, joined by a Motor6D, a Weld and a
 * WeldConstraint, in a Model with a pivot turned and moved, beside another.
 * With `factor`, each Model says its Scale, as a file of Studio's does.
 */
export function scalePlace(factor?: number): RbxDocument {
	const doc = blankPlace();
	const ws = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const made = (
		className: string,
		name: string,
		parent: RbxInstance,
		props: Record<string, Prop>,
	) => {
		const it: RbxInstance = {
			className,
			name,
			parent,
			children: [],
			service: false,
			props: new Map([["Name", { type: "String", value: utf8.encode(name) } as Prop]]),
		};
		for (const [key, prop] of Object.entries(props)) it.props.set(key, prop);
		parent.children.push(it);
		doc.instances.push(it);
		return it;
	};
	const ref = (value: RbxInstance | null): Prop => ({ type: "Ref", value });
	const model = (name: string, parent: RbxInstance, pivot: CFrameValue | null) =>
		made("Model", name, parent, {
			PrimaryPart: ref(null),
			WorldPivotData: { type: "OptionalCFrame", value: pivot },
			...(factor === undefined ? {} : { ScaleFactor: { type: "Float32", value: factor } }),
		});
	const part = (name: string, parent: RbxInstance, frame: Prop, size: number[]) =>
		made("Part", name, parent, {
			CFrame: frame,
			size: { type: "Vector3", value: size },
			PivotOffset: cf([0, 0.25, 0]),
		});

	const house = model("House", ws, at([10, 0, 4], TURNED));
	part("Floor", house, cf([10, 0.5, 4]), [12, 1, 10]);
	const rig = model("Rig", house, null);
	const torso = part("Torso", rig, cf([11, 3, 4], TURNED), [2, 2, 1]);
	// The arm a stud and a half to the torso's side, which its turn has along Z.
	const arm = part("Arm", rig, cf([11, 3, 2.5], TURNED), [1, 2, 1]);
	const hat = part("Hat", rig, cf([11, 4.5, 4], TURNED), [1, 1, 1]);
	const badge = part("Badge", rig, cf([10.4, 3.5, 4], TURNED), [0.2, 0.2, 0.1]);
	(rig.props.get("PrimaryPart") as Prop).value = torso;
	made("Motor6D", "Shoulder", torso, {
		C0: cf([1, 0.5, 0]),
		C1: cf([-0.5, 0.5, 0]),
		Part0: ref(torso),
		Part1: ref(arm),
	});
	made("Weld", "HatWeld", hat, {
		C0: cf([0, 1.5, 0]),
		C1: cf([0, 0, 0]),
		Part0: ref(torso),
		Part1: ref(hat),
	});
	made("WeldConstraint", "BadgeWeld", badge, {
		CFrame0: cf([0, 0.5, -0.6]),
		Part0Internal: ref(torso),
		Part1Internal: ref(badge),
	});
	const crate = part("Crate", ws, cf([40, 1, 0]), [2, 2, 2]);
	// One end on a part that is not in the rig: only the rig's own end grows with it.
	made("Weld", "Tether", torso, {
		C0: cf([0, 0, 2]),
		C1: cf([0, 0, 3]),
		Part0: ref(torso),
		Part1: ref(crate),
	});
	const from = made("Attachment", "From", torso, { CFrame: cf([0, 1, 0]) });
	const to = made("Attachment", "To", arm, { CFrame: cf([0, -1, 0]) });
	made("RopeConstraint", "Rope", torso, {
		Attachment0: ref(from),
		Attachment1: ref(to),
		Length: { type: "Float32", value: 2.5 },
	});
	const shed = model("Shed", ws, at([-20, 0, 0]));
	part("Wall", shed, cf([-20, 2, 0]), [4, 4, 1]);
	return doc;
}
