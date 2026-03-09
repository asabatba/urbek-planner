import type {
	BuildingDefs,
	ResourceSummary,
} from "./types";

const PALETTE = [
	"#d4a017",
	"#e07b30",
	"#a0522d",
	"#c0392b",
	"#27ae60",
	"#7f8c8d",
	"#8e44ad",
	"#2980b9",
	"#16a085",
	"#d35400",
	"#f39c12",
	"#1abc9c",
	"#e74c3c",
	"#9b59b6",
	"#3498db",
];

export function getFootprint(defs: BuildingDefs, type: string) {
	const def = defs[type];
	return { w: def?.footprint?.w || 1, h: def?.footprint?.h || 1 };
}

export function makeColorMap(defs: BuildingDefs): Record<string, string> {
	const map: Record<string, string> = { road: "#2d3340" };
	const presets: Record<string, string> = {
		farm: "#d4a017",
		farm_house: "#e07b30",
		tenant_farmer: "#a0522d",
		landlord_house: "#c0392b",
		orchard: "#27ae60",
		grain_silo: "#7f8c8d",
		fruit_processor: "#8e44ad",
	};
	let pi = 0;
	for (const k of Object.keys(defs)) {
		map[k] = presets[k] || PALETTE[pi++ % PALETTE.length];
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
