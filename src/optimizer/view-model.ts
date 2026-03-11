import { resolveBuildingAppearance } from "./config";
import type { BuildingDefs, ResourceSummary, Stats } from "./types";

export function getFootprint(defs: BuildingDefs, type: string) {
	const def = defs[type];
	return { w: def?.footprint?.w || 1, h: def?.footprint?.h || 1 };
}

export function makeColorMap(defs: BuildingDefs): Record<string, string> {
	const map: Record<string, string> = {
		road: resolveBuildingAppearance(defs, "road").color,
	};
	for (const k of Object.keys(defs)) {
		map[k] = resolveBuildingAppearance(defs, k).color;
	}
	return map;
}

export function makeMarkMap(defs: BuildingDefs): Record<string, string> {
	const map: Record<string, string> = {
		road: resolveBuildingAppearance(defs, "road").mark,
	};
	for (const k of Object.keys(defs)) {
		map[k] = resolveBuildingAppearance(defs, k).mark;
	}
	return map;
}

export function getAllRes(s: Stats): ResourceSummary[] {
	const keys = new Set([
		...Object.keys(s.production),
		...Object.keys(s.consumption),
	]);
	return [...keys].map((k) => ({
		key: k,
		prod: s.production[k] || 0,
		cons: s.consumption[k] || 0,
		net: (s.production[k] || 0) - (s.consumption[k] || 0),
	}));
}
