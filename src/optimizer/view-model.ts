import { isActive } from "./engine";
import type {
	BuildingCount,
	BuildingDefs,
	Grid,
	ResourceSummary,
	Stats,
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

export function computeStats(grid: Grid, defs: BuildingDefs): Stats {
	const H = grid.length;
	const W = grid[0].length;
	const t: Stats = {
		production: {},
		consumption: {},
		storage: {},
		residents: 0,
		happiness: 0,
		active: 0,
		inactive: 0,
		tiles: 0,
		roadTiles: 0,
	};
	const seen = new Set<number>();
	for (let r = 0; r < H; r++) {
		for (let c = 0; c < W; c++) {
			const cell = grid[r][c];
			if (!cell) continue;
			if (cell.type === "road") {
				t.roadTiles++;
				continue;
			}
			const key = cell.anchor[0] * 10000 + cell.anchor[1];
			if (seen.has(key)) continue;
			seen.add(key);
			t.tiles++;
			const def = defs[cell.type];
			if (!def) continue;
			if (isActive(grid, defs, cell.type, cell.anchor[0], cell.anchor[1])) {
				t.active++;
				if (def.production) {
					for (const [k, v] of Object.entries(def.production)) {
						t.production[k] = (t.production[k] || 0) + v;
					}
				}
				if (def.consumption) {
					for (const [k, v] of Object.entries(def.consumption)) {
						t.consumption[k] = (t.consumption[k] || 0) + v;
					}
				}
				if (def.storage) {
					for (const [k, v] of Object.entries(def.storage)) {
						t.storage[k] = (t.storage[k] || 0) + v;
					}
				}
				if (def.residents) t.residents += def.residents;
				if (def.happiness) t.happiness += def.happiness;
			} else {
				t.inactive++;
			}
		}
	}
	return t;
}

export function getBuildingCounts(
	grid: Grid,
	defs: BuildingDefs,
): BuildingCount[] {
	const H = grid.length;
	const W = grid[0].length;
	const counts: Record<string, number> = {};
	const actives: Record<string, number> = {};
	const seen = new Set<number>();
	for (let r = 0; r < H; r++) {
		for (let c = 0; c < W; c++) {
			const cell = grid[r][c];
			if (!cell || cell.type === "road") continue;
			const key = cell.anchor[0] * 10000 + cell.anchor[1];
			if (seen.has(key)) continue;
			seen.add(key);
			counts[cell.type] = (counts[cell.type] || 0) + 1;
			if (isActive(grid, defs, cell.type, cell.anchor[0], cell.anchor[1])) {
				actives[cell.type] = (actives[cell.type] || 0) + 1;
			}
		}
	}
	return Object.entries(counts)
		.map(([type, count]) => ({ type, count, active: actives[type] || 0 }))
		.sort((a, b) => b.count - a.count);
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
