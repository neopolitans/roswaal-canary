/**
 * What a handle let go writes into one instance, said as numbers: a part
 * resized, a pivot moved or turned. As numbers it can be sent to the window
 * that writes the place, which works it out from the values that has then
 * (`writesOf`), as it does for a handle of its own.
 */

import { orientationOf, rotationOf } from "../../../../core/rbx/edit.js";
import { pivotTurned, tidy } from "./handleDrag.js";

export type HandleHow =
	/** A part's side `axis` grown by so much, and its middle moved along with that. */
	| { kind: "resize"; axis: number; grow: number; shift: readonly number[] }
	/** A pivot moved, in the axes `property` is kept in. */
	| { kind: "pivotMove"; property: PivotProperty; by: readonly number[] }
	/** A pivot turned about `axis` of the world; `frame`: the part's own axes, for one kept in those. */
	| {
			kind: "pivotTurn";
			property: PivotProperty;
			axis: readonly number[];
			angle: number;
			frame?: readonly (readonly number[])[];
	  };
export type PivotProperty = "PivotOffset" | "WorldPivotData";
export type Writes = (now: ReadonlyMap<string, unknown>) => { property: string; value: unknown }[];

/** The properties to write into the instance `name`, from their values now. */
export function writesOf(how: HandleHow, name: string): Writes {
	return (now) => {
		if (how.kind === "resize") {
			const size = now.get("size");
			const frame = now.get("CFrame") as { position?: number[] } | undefined;
			if (!Array.isArray(size) || size.length !== 3 || !frame?.position)
				throw new Error(`${name} has no Size and CFrame to change.`);
			const { axis, grow, shift } = how;
			return [
				{
					property: "size",
					value: size.map((v: number, a: number) => (a === axis ? tidy(v + grow) : v)),
				},
				{
					property: "CFrame",
					value: { position: frame.position.map((v, a) => tidy(v + shift[a])) },
				},
			];
		}
		const { property } = how;
		const was = now.get(property) as { position?: number[]; orientation?: number[] } | undefined;
		if (how.kind === "pivotMove") {
			if (!was?.position) throw new Error(`${name} has no pivot of its own to move.`);
			return [{ property, value: { position: was.position.map((v, a) => tidy(v + how.by[a])) } }];
		}
		if (!was?.position || !was.orientation)
			throw new Error(`${name} has no pivot of its own to turn.`);
		const { axis, angle, frame } = how;
		const turned = pivotTurned(
			rotationOf(was.orientation),
			[...axis],
			angle,
			frame?.map((one) => [...one]),
		);
		return [
			{
				property,
				value: { position: [...was.position], orientation: orientationOf(turned).map(tidy) },
			},
		];
	};
}
