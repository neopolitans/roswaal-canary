/**
 * A letter for each entry of a menu, underlined in its name: pressed while the
 * menu is open, it chooses that entry.
 */

/**
 * Which letter of each of `names` is its own: the first of a word before any
 * other. One whose letters are all taken has somebody make room, who has
 * another of theirs to go to; -1 where nobody can. The first `stay` make no
 * room: those pressed most have the letter one would think of.
 */
export function lettersOf(names: readonly string[], stay = 0): number[] {
	const may = names.map((name) => {
		const all = Array.from({ length: name.length }, (_, i) => i).filter((i) =>
			/[a-z0-9]/i.test(name[i]),
		);
		const starts = (i: number) => i === 0 || /[\s-]/.test(name[i - 1]);
		return [...all.filter(starts), ...all.filter((i) => !starts(i))];
	});
	const letter = (k: number, i: number) => names[k][i].toLowerCase();
	const whose = new Map<string, number>();
	const at = names.map(() => -1);
	const take = (k: number, i: number) => {
		at[k] = i;
		whose.set(letter(k, i), k);
	};
	/** Finds one for `k`, and for whoever it has it from. */
	const seek = (k: number, asked: Set<string>): boolean => {
		const free = may[k].find((i) => !whose.has(letter(k, i)));
		if (free !== undefined) {
			take(k, free);
			return true;
		}
		for (const i of may[k]) {
			const mine = letter(k, i);
			const who = whose.get(mine) as number;
			if (asked.has(mine) || who < stay) continue;
			asked.add(mine);
			if (!seek(who, asked)) continue;
			take(k, i);
			return true;
		}
		return false;
	};
	names.forEach((_, k) => {
		seek(k, new Set());
	});
	return at;
}
