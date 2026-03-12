import { resolveBuildingAppearance } from "./config";
import type {
	BuildingCount,
	BuildingDefs,
	OptimizerResult,
	ResourceSummary,
	Stats,
} from "./types";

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

export function buildCountsView(
	result: OptimizerResult | null,
	defs: BuildingDefs | null,
	scope: "placed" | "enabled",
	sortBy: "count" | "type",
): BuildingCount[] {
	if (!result) return [];
	if (scope === "placed" || !defs) {
		return [...result.counts].sort((left, right) => {
			if (sortBy === "type") return left.type.localeCompare(right.type);
			if (right.count === left.count)
				return left.type.localeCompare(right.type);
			return right.count - left.count;
		});
	}
	const countMap = new Map(result.counts.map((entry) => [entry.type, entry]));
	const items: BuildingCount[] = Object.keys(defs).map((type) => {
		const current = countMap.get(type);
		return current ?? { type, count: 0, active: 0 };
	});
	return items.sort((left, right) => {
		if (sortBy === "type") return left.type.localeCompare(right.type);
		if (right.count === left.count) return left.type.localeCompare(right.type);
		return right.count - left.count;
	});
}

export function formatTimestamp(value?: string) {
	if (!value) return "—";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value;
	return date.toLocaleTimeString();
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
