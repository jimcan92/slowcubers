import type { AlgCase } from './sets.ts';

export interface CaseGroup {
	name: string;
	cases: AlgCase[];
}

/** The cases by group, in the order in which the groups first come up. */
export function groupsOf(cases: AlgCase[]): CaseGroup[] {
	const groups = new Map<string, CaseGroup>();
	for (const c of cases) {
		const group = groups.get(c.group);
		if (group) group.cases.push(c);
		else groups.set(c.group, { name: c.group, cases: [c] });
	}
	return [...groups.values()];
}
