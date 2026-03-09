import { useCallback, useEffect, useMemo, useRef, useState } from "react";

// ═══════════════════════════════════════════════════════════════
// DEFAULT BUILDING DEFINITIONS
// ═══════════════════════════════════════════════════════════════
const DEFAULT_DEFS = {
	farm: {
		production: { food: 22 },
		consumption: { work: 5 },
		constraints: { road_distance_max: 5 },
	},
	farm_house: {
		production: { food: 100 },
		storage: { food: 200 },
		constraints: { road_distance_max: 3 },
		requirements: [
			{
				type: "count",
				target: "farm_house",
				radius: 5,
				operator: "=",
				value: 0,
			},
			{ type: "count", target: "farm", radius: 3, operator: ">=", value: 12 },
		],
	},
	tenant_farmer: {
		production: { food: 75 },
		storage: { food: 50 },
		residents: 10,
		happiness: 1,
		requirements: [
			{
				type: "count",
				target: "tenant_farmer",
				radius: 1,
				operator: "<=",
				value: 5,
			},
			{ type: "count", target: "farm", radius: 1, operator: ">=", value: 3 },
		],
	},
	landlord_house: {
		footprint: { w: 2, h: 2 },
		production: { food: 300 },
		storage: { food: 200 },
		consumption: { work: 100 },
		residents: 10,
		happiness: 11,
		requirements: [
			{
				type: "count",
				target: "landlord_house",
				radius: 8,
				operator: "=",
				value: 0,
			},
			{
				type: "count",
				target: "tenant_farmer",
				radius: 5,
				operator: ">=",
				value: 4,
			},
		],
	},
	orchard: {
		production: { fruit: 32 },
		consumption: { work: 5, skilled_work: 7 },
		constraints: { road_distance_max: 5 },
		requirements: [
			{
				type: "environment",
				target: "pollution",
				radius: 6,
				operator: "=",
				value: 0,
			},
			{
				type: "count",
				target: "farm_house",
				radius: 6,
				operator: ">=",
				value: 1,
			},
		],
	},
	grain_silo: {
		footprint: { w: 2, h: 2 },
		production: { food: 200 },
		storage: { food: 200 },
		constraints: { road_distance_max: 3 },
		requirements: [
			{
				type: "count",
				target: "grain_silo",
				radius: 6,
				operator: "=",
				value: 0,
			},
			{
				type: "count",
				target: "modern_grain_silo",
				radius: 6,
				operator: "=",
				value: 0,
			},
			{
				type: "count",
				target: "farm_house",
				radius: 6,
				operator: ">=",
				value: 2,
			},
		],
	},
	fruit_processor: {
		footprint: { w: 2, h: 2 },
		production: { food: 1800 },
		consumption: {
			work: 100,
			skilled_work: 100,
			high_skilled_work: 200,
			energy: 100,
			science: 1,
		},
		constraints: { road_distance_max: 3 },
		requirements: [
			{
				type: "count",
				target: "orchard",
				radius: 6,
				operator: ">=",
				value: 50,
			},
			{
				type: "count",
				target: "fruit_processor",
				radius: 6,
				operator: "=",
				value: 0,
			},
		],
	},
};

// ═══════════════════════════════════════════════════════════════
// SCORING — what we maximize (total production value)
// ═══════════════════════════════════════════════════════════════
function buildingScore(def) {
	let s = 0;
	if (def.production) for (const v of Object.values(def.production)) s += v;
	return s;
}

// ═══════════════════════════════════════════════════════════════
// GRID PRIMITIVES
// ═══════════════════════════════════════════════════════════════
const getFp = (defs, t) => {
	const b = defs[t];
	return b
		? { w: b.footprint?.w || 1, h: b.footprint?.h || 1 }
		: { w: 1, h: 1 };
};

function makeGrid(W, H) {
	return Array.from({ length: H }, () => Array(W).fill(null));
}
function cloneGrid(g) {
	return g.map((r) => r.map((c) => (c ? { ...c } : null)));
}

function placeBuilding(grid, defs, type, r, c) {
	const { w, h } = getFp(defs, type);
	for (let dr = 0; dr < h; dr++)
		for (let dc = 0; dc < w; dc++)
			grid[r + dr][c + dc] = { type, anchor: [r, c] };
}

function canFit(grid, defs, type, r, c) {
	const { w, h } = getFp(defs, type);
	const H = grid.length,
		W = grid[0].length;
	if (r + h > H || c + w > W) return false;
	for (let dr = 0; dr < h; dr++)
		for (let dc = 0; dc < w; dc++)
			if (grid[r + dr][c + dc] !== null) return false;
	return true;
}

// ═══════════════════════════════════════════════════════════════
// REQUIREMENT CHECKING
// ═══════════════════════════════════════════════════════════════
function countInRadius(grid, targetType, r, c, bw, bh, radius, selfAnchor) {
	const H = grid.length,
		W = grid[0].length;
	const seen = new Set();
	let count = 0;
	for (
		let nr = Math.max(0, r - radius);
		nr <= Math.min(H - 1, r + bh - 1 + radius);
		nr++
	) {
		for (
			let nc = Math.max(0, c - radius);
			nc <= Math.min(W - 1, c + bw - 1 + radius);
			nc++
		) {
			const cell = grid[nr][nc];
			if (!cell || cell.type !== targetType) continue;
			const key = cell.anchor[0] * 10000 + cell.anchor[1];
			if (seen.has(key)) continue;
			seen.add(key);
			if (
				selfAnchor &&
				cell.anchor[0] === selfAnchor[0] &&
				cell.anchor[1] === selfAnchor[1]
			)
				continue;
			// Chebyshev distance to nearest footprint cell
			let minD = Infinity;
			for (let br = r; br < r + bh; br++)
				for (let bc = c; bc < c + bw; bc++)
					minD = Math.min(minD, Math.max(Math.abs(nr - br), Math.abs(nc - bc)));
			if (minD <= radius) count++;
		}
	}
	return count;
}

function nearestRoadDist(grid, r, c, bw, bh) {
	const H = grid.length,
		W = grid[0].length;
	let best = Infinity;
	for (let nr = 0; nr < H; nr++)
		for (let nc = 0; nc < W; nc++) {
			if (!grid[nr][nc] || grid[nr][nc].type !== "road") continue;
			for (let br = r; br < r + bh; br++)
				for (let bc = c; bc < c + bw; bc++)
					best = Math.min(best, Math.max(Math.abs(nr - br), Math.abs(nc - bc)));
			if (best <= 1) return best;
		}
	return best;
}

function checkOp(actual, op, expected) {
	switch (op) {
		case "=":
		case "==":
			return actual === expected;
		case ">=":
			return actual >= expected;
		case "<=":
			return actual <= expected;
		case ">":
			return actual > expected;
		case "<":
			return actual < expected;
		default:
			return false;
	}
}

function isActive(grid, defs, type, r, c) {
	const def = defs[type];
	if (!def) return false;
	const { w, h } = getFp(defs, type);
	if (def.constraints?.road_distance_max != null) {
		if (nearestRoadDist(grid, r, c, w, h) > def.constraints.road_distance_max)
			return false;
	}
	if (!def.requirements) return true;
	for (const req of def.requirements) {
		if (req.type === "count") {
			const cnt = countInRadius(grid, req.target, r, c, w, h, req.radius, [
				r,
				c,
			]);
			if (!checkOp(cnt, req.operator, req.value)) return false;
		}
		if (req.type === "environment") continue; // assume clean
	}
	return true;
}

// ═══════════════════════════════════════════════════════════════
// NEIGHBORHOOD SCORE — scores ALL buildings in radius of a point
// This is the key: changing one cell affects activation of ALL
// nearby buildings, and this captures that cascade.
// ═══════════════════════════════════════════════════════════════
function getMaxRadius(defs) {
	let mx = 0;
	for (const def of Object.values(defs)) {
		if (def.requirements)
			for (const r of def.requirements) mx = Math.max(mx, r.radius);
		if (def.constraints?.road_distance_max)
			mx = Math.max(mx, def.constraints.road_distance_max);
	}
	return Math.max(mx, 1);
}

function neighborhoodScore(grid, defs, r, c, radius) {
	const H = grid.length,
		W = grid[0].length;
	const seen = new Set();
	let score = 0;
	for (
		let nr = Math.max(0, r - radius);
		nr <= Math.min(H - 1, r + radius);
		nr++
	) {
		for (
			let nc = Math.max(0, c - radius);
			nc <= Math.min(W - 1, c + radius);
			nc++
		) {
			const cell = grid[nr][nc];
			if (!cell || cell.type === "road") continue;
			const key = cell.anchor[0] * 10000 + cell.anchor[1];
			if (seen.has(key)) continue;
			seen.add(key);
			const def = defs[cell.type];
			if (
				def &&
				isActive(grid, defs, cell.type, cell.anchor[0], cell.anchor[1])
			) {
				score += buildingScore(def);
			}
		}
	}
	return score;
}

// ═══════════════════════════════════════════════════════════════
// ROAD PLACEMENT
// ═══════════════════════════════════════════════════════════════
function placeRoads(grid, defs) {
	let minDist = Infinity;
	for (const def of Object.values(defs)) {
		if (def.constraints?.road_distance_max != null)
			minDist = Math.min(minDist, def.constraints.road_distance_max);
	}
	if (minDist === Infinity) return;
	const H = grid.length,
		W = grid[0].length;
	const spacing = 2 * minDist + 1;
	for (let r = minDist; r < H; r += spacing)
		for (let c = 0; c < W; c++) grid[r][c] = { type: "road", anchor: [r, c] };
}

// ═══════════════════════════════════════════════════════════════
// OPTIMIZER
// ═══════════════════════════════════════════════════════════════
function runOptimizer(W, H, defs) {
	const grid = makeGrid(W, H);
	const maxR = getMaxRadius(defs);
	const types = Object.keys(defs);
	const log = [];
	const addLog = (m) => log.push(m);
	const GH = H,
		GW = W;

	// Categorize
	const types1x1 = types.filter(
		(t) => getFp(defs, t).w === 1 && getFp(defs, t).h === 1,
	);
	const noReq1x1 = types1x1
		.filter((t) => !defs[t].requirements || defs[t].requirements.length === 0)
		.sort((a, b) => buildingScore(defs[b]) - buildingScore(defs[a]));
	const allSorted = [...types].sort(
		(a, b) => buildingScore(defs[b]) - buildingScore(defs[a]),
	);
	const bigTypes = types
		.filter((t) => getFp(defs, t).w > 1 || getFp(defs, t).h > 1)
		.sort((a, b) => buildingScore(defs[b]) - buildingScore(defs[a]));

	// ── Phase 0: Roads ──
	addLog("Phase 0: Roads");
	placeRoads(grid, defs);

	// ── Phase 1: Fill with best no-req building ──
	const bestBase = noReq1x1[0];
	addLog(
		`Phase 1: Fill base → ${bestBase} (${buildingScore(defs[bestBase])} prod)`,
	);
	if (bestBase) {
		for (let r = 0; r < GH; r++)
			for (let c = 0; c < GW; c++)
				if (grid[r][c] === null) placeBuilding(grid, defs, bestBase, r, c);
	}

	const totalScore = () => {
		let s = 0;
		const seen = new Set();
		for (let r = 0; r < GH; r++)
			for (let c = 0; c < GW; c++) {
				const cell = grid[r][c];
				if (!cell || cell.type === "road") continue;
				const key = cell.anchor[0] * 10000 + cell.anchor[1];
				if (seen.has(key)) continue;
				seen.add(key);
				if (isActive(grid, defs, cell.type, cell.anchor[0], cell.anchor[1]))
					s += buildingScore(defs[cell.type]);
			}
		return s;
	};

	addLog(`  Base score: ${totalScore()}`);

	// ── Phase 2: Iterative marginal-value upgrades ──
	addLog("Phase 2: Marginal upgrades (1×1 swaps + 2×2 promotions)");
	let pass = 0;
	let improved = true;

	while (improved && pass < 120) {
		improved = false;
		pass++;

		// A) 1×1 cell-by-cell replacement
		for (let r = 0; r < GH; r++) {
			for (let c = 0; c < GW; c++) {
				const cell = grid[r][c];
				if (!cell || cell.type === "road") continue;
				if (cell.anchor[0] !== r || cell.anchor[1] !== c) continue;
				const { w, h } = getFp(defs, cell.type);
				if (w !== 1 || h !== 1) continue;

				const oldType = cell.type;
				const before = neighborhoodScore(grid, defs, r, c, maxR);
				let bestDelta = 0,
					bestType = null;

				for (const nt of types1x1) {
					if (nt === oldType) continue;
					grid[r][c] = { type: nt, anchor: [r, c] };
					const delta = neighborhoodScore(grid, defs, r, c, maxR) - before;
					if (delta > bestDelta) {
						bestDelta = delta;
						bestType = nt;
					}
				}
				// Always restore before committing
				grid[r][c] = { type: oldType, anchor: [r, c] };
				if (bestType) {
					grid[r][c] = { type: bestType, anchor: [r, c] };
					improved = true;
				}
			}
		}

		// B) 2×2 promotions
		for (const bType of bigTypes) {
			const bFp = getFp(defs, bType);
			for (let r = 0; r <= GH - bFp.h; r++) {
				for (let c = 0; c <= GW - bFp.w; c++) {
					let canReplace = true;
					const saved = [];
					for (let dr = 0; dr < bFp.h && canReplace; dr++) {
						for (let dc = 0; dc < bFp.w && canReplace; dc++) {
							const cell = grid[r + dr][c + dc];
							saved.push(cell);
							if (cell === null) continue;
							if (cell.type === "road") {
								canReplace = false;
								continue;
							}
							const fp2 = getFp(defs, cell.type);
							if (fp2.w !== 1 || fp2.h !== 1) {
								canReplace = false;
								continue;
							}
							if (cell.anchor[0] !== r + dr || cell.anchor[1] !== c + dc)
								canReplace = false;
						}
					}
					if (!canReplace) continue;

					const evalR = maxR + Math.max(bFp.w, bFp.h);
					const before = neighborhoodScore(grid, defs, r, c, evalR);

					// Clear and place
					for (let dr = 0; dr < bFp.h; dr++)
						for (let dc = 0; dc < bFp.w; dc++) grid[r + dr][c + dc] = null;
					placeBuilding(grid, defs, bType, r, c);
					const after = neighborhoodScore(grid, defs, r, c, evalR);

					if (after > before) {
						improved = true;
					} else {
						// Restore
						let i = 0;
						for (let dr = 0; dr < bFp.h; dr++)
							for (let dc = 0; dc < bFp.w; dc++)
								grid[r + dr][c + dc] = saved[i++];
					}
				}
			}
		}

		if (pass % 3 === 0) addLog(`  Pass ${pass}: ${totalScore()}`);
	}
	addLog(`  Converged after ${pass} passes → ${totalScore()}`);

	// ── Phase 3: Pairwise swap local search ──
	addLog("Phase 3: Pairwise swaps");
	let swapCount = 0,
		swapRound = 0,
		swapImproved = true;
	while (swapImproved && swapRound < 6) {
		swapImproved = false;
		swapRound++;
		for (let r1 = 0; r1 < GH; r1++) {
			for (let c1 = 0; c1 < GW; c1++) {
				const a = grid[r1][c1];
				if (!a || a.type === "road" || a.anchor[0] !== r1 || a.anchor[1] !== c1)
					continue;
				if (getFp(defs, a.type).w !== 1) continue;

				const sr = Math.min(maxR, 8);
				for (
					let r2 = Math.max(0, r1 - sr);
					r2 <= Math.min(GH - 1, r1 + sr);
					r2++
				) {
					for (
						let c2 = Math.max(0, c1 - sr);
						c2 <= Math.min(GW - 1, c1 + sr);
						c2++
					) {
						if (r2 === r1 && c2 <= c1) continue;
						const b = grid[r2][c2];
						if (!b || b.type === "road" || b.type === a.type) continue;
						if (b.anchor[0] !== r2 || b.anchor[1] !== c2) continue;
						if (getFp(defs, b.type).w !== 1) continue;

						const evalR = maxR + Math.max(Math.abs(r2 - r1), Math.abs(c2 - c1));
						const mr = Math.floor((r1 + r2) / 2),
							mc = Math.floor((c1 + c2) / 2);
						const before = neighborhoodScore(grid, defs, mr, mc, evalR);

						const aType = a.type,
							bType = b.type;
						grid[r1][c1] = { type: bType, anchor: [r1, c1] };
						grid[r2][c2] = { type: aType, anchor: [r2, c2] };
						const after = neighborhoodScore(grid, defs, mr, mc, evalR);

						if (after > before) {
							swapImproved = true;
							swapCount++;
						} else {
							grid[r1][c1] = { type: aType, anchor: [r1, c1] };
							grid[r2][c2] = { type: bType, anchor: [r2, c2] };
						}
					}
				}
			}
		}
	}
	addLog(`  ${swapCount} swaps → ${totalScore()}`);

	// ── Phase 4: Final replacement pass ──
	addLog("Phase 4: Final cleanup");
	let fr = 0;
	for (let r = 0; r < GH; r++) {
		for (let c = 0; c < GW; c++) {
			const cell = grid[r][c];
			if (
				!cell ||
				cell.type === "road" ||
				cell.anchor[0] !== r ||
				cell.anchor[1] !== c
			)
				continue;
			if (getFp(defs, cell.type).w !== 1) continue;

			const oldType = cell.type;
			const before = neighborhoodScore(grid, defs, r, c, maxR);
			let bestD = 0,
				bestT = null;
			for (const nt of types1x1) {
				if (nt === oldType) continue;
				grid[r][c] = { type: nt, anchor: [r, c] };
				const d = neighborhoodScore(grid, defs, r, c, maxR) - before;
				if (d > bestD) {
					bestD = d;
					bestT = nt;
				}
			}
			grid[r][c] = { type: oldType, anchor: [r, c] };
			if (bestT) {
				grid[r][c] = { type: bestT, anchor: [r, c] };
				fr++;
			}
		}
	}
	addLog(`  ${fr} final replacements → ${totalScore()}`);
	addLog("Done ✓");

	return { grid, log, score: totalScore() };
}

// ═══════════════════════════════════════════════════════════════
// FULL STATS
// ═══════════════════════════════════════════════════════════════
function computeStats(grid, defs) {
	const H = grid.length,
		W = grid[0].length;
	const t = {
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
	const seen = new Set();
	for (let r = 0; r < H; r++)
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
				if (def.production)
					for (const [k, v] of Object.entries(def.production))
						t.production[k] = (t.production[k] || 0) + v;
				if (def.consumption)
					for (const [k, v] of Object.entries(def.consumption))
						t.consumption[k] = (t.consumption[k] || 0) + v;
				if (def.storage)
					for (const [k, v] of Object.entries(def.storage))
						t.storage[k] = (t.storage[k] || 0) + v;
				if (def.residents) t.residents += def.residents;
				if (def.happiness) t.happiness += def.happiness;
			} else t.inactive++;
		}
	return t;
}

function getBuildingCounts(grid, defs) {
	const H = grid.length,
		W = grid[0].length;
	const counts = {},
		actives = {};
	const seen = new Set();
	for (let r = 0; r < H; r++)
		for (let c = 0; c < W; c++) {
			const cell = grid[r][c];
			if (!cell || cell.type === "road") continue;
			const key = cell.anchor[0] * 10000 + cell.anchor[1];
			if (seen.has(key)) continue;
			seen.add(key);
			counts[cell.type] = (counts[cell.type] || 0) + 1;
			if (isActive(grid, defs, cell.type, cell.anchor[0], cell.anchor[1]))
				actives[cell.type] = (actives[cell.type] || 0) + 1;
		}
	return Object.entries(counts)
		.map(([type, count]) => ({ type, count, active: actives[type] || 0 }))
		.sort((a, b) => b.count - a.count);
}

// ═══════════════════════════════════════════════════════════════
// COLORS
// ═══════════════════════════════════════════════════════════════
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
function makeColorMap(defs) {
	const map = { road: "#2d3340" };
	const presets = {
		farm: "#d4a017",
		farm_house: "#e07b30",
		tenant_farmer: "#a0522d",
		landlord_house: "#c0392b",
		orchard: "#27ae60",
		grain_silo: "#7f8c8d",
		fruit_processor: "#8e44ad",
	};
	let pi = 0;
	for (const k of Object.keys(defs))
		map[k] = presets[k] || PALETTE[pi++ % PALETTE.length];
	return map;
}

// ═══════════════════════════════════════════════════════════════
// UI
// ═══════════════════════════════════════════════════════════════
const FONT = "'JetBrains Mono', 'Fira Code', 'Source Code Pro', monospace";

export default function UrbekOptimizer() {
	const [width, setWidth] = useState(24);
	const [height, setHeight] = useState(24);
	const [grid, setGrid] = useState(null);
	const [stats, setStats] = useState(null);
	const [running, setRunning] = useState(false);
	const [logLines, setLogLines] = useState([]);
	const [hovered, setHovered] = useState(null);
	const [defsText, setDefsText] = useState("");
	const [showEditor, setShowEditor] = useState(false);
	const [error, setError] = useState(null);
	const [elapsed, setElapsed] = useState(null);
	const [showInactive, setShowInactive] = useState(false);
	const logRef = useRef(null);

	const defs = useMemo(() => {
		if (!defsText.trim()) return DEFAULT_DEFS;
		try {
			const parsed = JSON.parse(defsText);
			setError(null);
			const raw = parsed.buildings || parsed;
			for (const def of Object.values(raw)) {
				if (def.constraints) delete def.constraints.buildable_in;
			}
			return raw;
		} catch (e) {
			setError(e.message);
			return DEFAULT_DEFS;
		}
	}, [defsText]);

	const colorMap = useMemo(() => makeColorMap(defs), [defs]);

	useEffect(() => {
		if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
	}, [logLines]);

	const handleRun = useCallback(() => {
		setRunning(true);
		setLogLines(["Starting..."]);
		setTimeout(() => {
			const t0 = performance.now();
			const result = runOptimizer(width, height, defs);
			const dt = performance.now() - t0;
			setGrid(result.grid);
			setLogLines(result.log);
			setStats(computeStats(result.grid, defs));
			setElapsed(dt);
			setRunning(false);
		}, 30);
	}, [width, height, defs]);

	const cellSize = grid
		? Math.max(
				6,
				Math.min(
					26,
					Math.floor(Math.min(560 / grid[0].length, 500 / grid.length)),
				),
			)
		: 20;

	const inactiveSet = useMemo(() => {
		if (!grid || !showInactive) return new Set();
		const s = new Set();
		const seen = new Set();
		for (let r = 0; r < grid.length; r++)
			for (let c = 0; c < grid[0].length; c++) {
				const cell = grid[r][c];
				if (!cell || cell.type === "road") continue;
				const key = cell.anchor[0] * 10000 + cell.anchor[1];
				if (seen.has(key)) continue;
				seen.add(key);
				if (!isActive(grid, defs, cell.type, cell.anchor[0], cell.anchor[1])) {
					const { w, h } = getFp(defs, cell.type);
					for (let dr = 0; dr < h; dr++)
						for (let dc = 0; dc < w; dc++)
							s.add((cell.anchor[0] + dr) * 10000 + cell.anchor[1] + dc);
				}
			}
		return s;
	}, [grid, defs, showInactive]);

	const usableTiles = grid
		? (() => {
				let t = 0;
				for (const row of grid)
					for (const c of row) if (c && c.type !== "road") t++;
				return t;
			})()
		: 0;

	return (
		<div
			style={{
				fontFamily: FONT,
				background: "#0c0f16",
				color: "#c8cdd6",
				minHeight: "100vh",
				padding: 20,
			}}
		>
			<div style={{ marginBottom: 14 }}>
				<h1
					style={{
						fontSize: 18,
						fontWeight: 800,
						margin: 0,
						color: "#e8e0d4",
						letterSpacing: 2,
					}}
				>
					URBEK LAYOUT OPTIMIZER
				</h1>
				<div style={{ fontSize: 9, color: "#4b5260", marginTop: 2 }}>
					Maximizes total production · Activation-aware marginal scoring ·
					Multi-phase
				</div>
			</div>

			{/* Controls */}
			<div
				style={{
					display: "flex",
					gap: 8,
					flexWrap: "wrap",
					alignItems: "flex-end",
					marginBottom: 12,
					padding: "8px 12px",
					borderRadius: 6,
					background: "#141820",
					border: "1px solid #1f2430",
				}}
			>
				<Lab text="W">
					<NI value={width} onChange={setWidth} min={1} max={48} />
				</Lab>
				<Lab text="H">
					<NI value={height} onChange={setHeight} min={1} max={48} />
				</Lab>
				<Btn onClick={handleRun} disabled={running} bg="#2563eb">
					{running ? "⏳ …" : "▶ Optimize"}
				</Btn>
				<Btn
					onClick={() => {
						setGrid(null);
						setStats(null);
						setLogLines([]);
						setElapsed(null);
					}}
					bg="#374151"
				>
					Clear
				</Btn>
				<Btn onClick={() => setShowEditor(!showEditor)} bg="#4b5563">
					{showEditor ? "Hide" : "Edit"} JSON
				</Btn>
				{grid && (
					<Btn
						onClick={() => setShowInactive(!showInactive)}
						bg={showInactive ? "#b45309" : "#4b5563"}
					>
						{showInactive ? "Hide" : "Show"} inactive
					</Btn>
				)}
				{elapsed != null && (
					<span style={{ fontSize: 9, color: "#4b5260" }}>
						{elapsed < 1000
							? `${elapsed.toFixed(0)}ms`
							: `${(elapsed / 1000).toFixed(1)}s`}
					</span>
				)}
			</div>

			{showEditor && (
				<textarea
					value={defsText}
					onChange={(e) => setDefsText(e.target.value)}
					placeholder="Paste JSON (buildable_in auto-stripped). Leave empty for defaults."
					style={{
						width: "100%",
						height: 140,
						fontFamily: FONT,
						fontSize: 9,
						background: "#141820",
						color: "#c8cdd6",
						border: "1px solid #1f2430",
						borderRadius: 6,
						padding: 8,
						resize: "vertical",
						boxSizing: "border-box",
						marginBottom: 12,
					}}
				/>
			)}
			{error && (
				<div style={{ color: "#ef4444", fontSize: 9, marginBottom: 8 }}>
					Parse error: {error}
				</div>
			)}

			<div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
				{/* Grid */}
				<div style={{ flexShrink: 0 }}>
					{grid ? (
						<div
							style={{
								position: "relative",
								width: grid[0].length * cellSize,
								height: grid.length * cellSize,
								background: "#0a0d14",
								borderRadius: 6,
								overflow: "hidden",
								border: "1px solid #1f2430",
							}}
						>
							{grid.flatMap((row, r) =>
								row.map((cell, c) => {
									const inactive =
										showInactive && inactiveSet.has(r * 10000 + c);
									return (
										<div
											key={`${r}-${c}`}
											onMouseEnter={() =>
												setHovered(
													cell
														? { r, c, type: cell.type, anchor: cell.anchor }
														: { r, c, type: null },
												)
											}
											onMouseLeave={() => setHovered(null)}
											style={{
												position: "absolute",
												left: c * cellSize,
												top: r * cellSize,
												width: cellSize - (cellSize > 10 ? 1 : 0),
												height: cellSize - (cellSize > 10 ? 1 : 0),
												background: cell
													? colorMap[cell.type] || "#e74c3c"
													: "#12151e",
												opacity: inactive ? 0.2 : 1,
												borderRadius: cellSize > 14 ? 2 : 0,
											}}
										/>
									);
								}),
							)}
						</div>
					) : (
						<div
							style={{
								width: 360,
								height: 240,
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								background: "#0a0d14",
								borderRadius: 6,
								border: "1px solid #1f2430",
								color: "#3a3f4b",
								fontSize: 11,
							}}
						>
							Press ▶ Optimize
						</div>
					)}
					{hovered && (
						<div
							style={{
								marginTop: 4,
								fontSize: 9,
								color: "#555b68",
								padding: "2px 6px",
								background: "#141820",
								borderRadius: 3,
							}}
						>
							({hovered.r},{hovered.c}){" "}
							{hovered.type ? (
								<span
									style={{ color: colorMap[hovered.type], fontWeight: 700 }}
								>
									{hovered.type.replace(/_/g, " ")}
									{hovered.type !== "road" &&
										grid &&
										(isActive(
											grid,
											defs,
											hovered.type,
											hovered.anchor?.[0] ?? hovered.r,
											hovered.anchor?.[1] ?? hovered.c,
										)
											? " ✓"
											: " ✗")}
								</span>
							) : (
								"empty"
							)}
						</div>
					)}
				</div>

				{/* Sidebar */}
				<div style={{ flex: 1, minWidth: 200, maxWidth: 320 }}>
					<Panel title="Legend">
						{Object.keys(defs).map((t) => {
							const def = defs[t];
							const { w, h } = getFp(defs, t);
							const prod = def.production
								? Object.entries(def.production)
										.map(([k, v]) => `+${v} ${k}`)
										.join(", ")
								: "—";
							const nReqs = (def.requirements || []).filter(
								(r) => r.type === "count",
							).length;
							return (
								<div
									key={t}
									style={{
										display: "flex",
										alignItems: "center",
										gap: 5,
										marginBottom: 2,
										fontSize: 9,
									}}
								>
									<div
										style={{
											width: 10,
											height: 10,
											borderRadius: 2,
											background: colorMap[t],
											flexShrink: 0,
										}}
									/>
									<span style={{ color: "#e8e0d4", fontWeight: 600 }}>
										{t.replace(/_/g, " ")}
									</span>
									{w > 1 && (
										<span style={{ color: "#4b5260" }}>
											{w}×{h}
										</span>
									)}
									<span
										style={{
											color: "#4b5260",
											marginLeft: "auto",
											whiteSpace: "nowrap",
										}}
									>
										{prod}
									</span>
									{nReqs > 0 && (
										<span style={{ color: "#f59e0b", fontSize: 8 }}>
											{nReqs}r
										</span>
									)}
								</div>
							);
						})}
						<div
							style={{
								display: "flex",
								alignItems: "center",
								gap: 5,
								marginTop: 2,
								fontSize: 9,
							}}
						>
							<div
								style={{
									width: 10,
									height: 10,
									borderRadius: 2,
									background: colorMap.road,
									flexShrink: 0,
								}}
							/>
							<span style={{ color: "#4b5260" }}>road</span>
						</div>
					</Panel>

					{stats && (
						<Panel title="Production">
							<Row l="Active" v={stats.active} clr="#22c55e" />
							<Row
								l="Inactive"
								v={stats.inactive}
								clr={stats.inactive > 0 ? "#ef4444" : "#4b5260"}
							/>
							{stats.residents > 0 && (
								<Row l="Residents" v={stats.residents} clr="#60a5fa" />
							)}
							{stats.happiness > 0 && (
								<Row l="Happiness" v={stats.happiness} clr="#fbbf24" />
							)}
							<div
								style={{
									borderTop: "1px solid #1f2430",
									paddingTop: 4,
									marginTop: 4,
								}}
							>
								<div
									style={{
										fontSize: 8,
										color: "#4b5260",
										textTransform: "uppercase",
										letterSpacing: 1,
										marginBottom: 2,
									}}
								>
									Resource · Total (per tile)
								</div>
								{getAllRes(stats).map(({ key, prod, cons, net }) => (
									<div
										key={key}
										style={{
											display: "flex",
											justifyContent: "space-between",
											fontSize: 10,
											marginBottom: 1,
										}}
									>
										<span style={{ color: "#9ca3af" }}>{key}</span>
										<span>
											<span
												style={{
													color: net >= 0 ? "#22c55e" : "#ef4444",
													fontWeight: 700,
												}}
											>
												{net}
											</span>
											<span style={{ color: "#4b5260", fontSize: 8 }}>
												{" "}
												({(net / Math.max(1, usableTiles)).toFixed(1)}/t)
											</span>
										</span>
									</div>
								))}
							</div>
						</Panel>
					)}

					{grid && (
						<Panel title="Counts">
							{getBuildingCounts(grid, defs).map(({ type, count, active }) => (
								<div
									key={type}
									style={{
										display: "flex",
										justifyContent: "space-between",
										fontSize: 9,
										marginBottom: 1,
									}}
								>
									<span style={{ color: colorMap[type] }}>
										{type.replace(/_/g, " ")}
									</span>
									<span>
										<span style={{ color: "#22c55e" }}>{active}</span>
										<span style={{ color: "#4b5260" }}>/{count}</span>
									</span>
								</div>
							))}
						</Panel>
					)}

					{logLines.length > 0 && (
						<Panel title="Log">
							<div
								ref={logRef}
								style={{
									fontSize: 8,
									maxHeight: 130,
									overflowY: "auto",
									lineHeight: 1.5,
									color: "#4b5260",
								}}
							>
								{logLines.map((l, i) => (
									<div
										key={i}
										style={{
											color: l.includes("✓")
												? "#22c55e"
												: l.includes("→")
													? "#e8e0d4"
													: "#6b7280",
										}}
									>
										{l}
									</div>
								))}
							</div>
						</Panel>
					)}
				</div>
			</div>
		</div>
	);
}

// ── Tiny helpers ──
function getAllRes(s) {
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
function Panel({ title, children }) {
	return (
		<div
			style={{
				background: "#141820",
				border: "1px solid #1f2430",
				borderRadius: 6,
				padding: "6px 10px",
				marginBottom: 8,
			}}
		>
			<div
				style={{
					fontSize: 8,
					fontWeight: 700,
					textTransform: "uppercase",
					letterSpacing: 1.5,
					color: "#4b5260",
					marginBottom: 5,
				}}
			>
				{title}
			</div>
			{children}
		</div>
	);
}
function Lab({ text, children }) {
	return (
		<label
			style={{
				display: "flex",
				flexDirection: "column",
				gap: 1,
				fontSize: 8,
				color: "#4b5260",
			}}
		>
			{text}
			{children}
		</label>
	);
}
function NI({ value, onChange, min, max }) {
	return (
		<input
			type="number"
			value={value}
			min={min}
			max={max}
			onChange={(e) =>
				onChange(Math.max(min, Math.min(max, parseInt(e.target.value) || min)))
			}
			style={{
				fontFamily: "'JetBrains Mono', monospace",
				fontSize: 10,
				padding: "2px 5px",
				width: 46,
				background: "#0c0f16",
				color: "#c8cdd6",
				border: "1px solid #1f2430",
				borderRadius: 3,
				outline: "none",
			}}
		/>
	);
}
function Btn({ onClick, disabled, bg, children }) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			style={{
				fontFamily: "'JetBrains Mono', monospace",
				fontSize: 10,
				fontWeight: 600,
				padding: "4px 12px",
				borderRadius: 4,
				border: "none",
				cursor: disabled ? "not-allowed" : "pointer",
				background: disabled ? "#374151" : bg,
				color: "#e8e0d4",
				opacity: disabled ? 0.5 : 1,
			}}
		>
			{children}
		</button>
	);
}
function Row({ l, v, clr }) {
	return (
		<div
			style={{
				display: "flex",
				justifyContent: "space-between",
				fontSize: 10,
				marginBottom: 1,
			}}
		>
			<span style={{ color: "#9ca3af" }}>{l}</span>
			<span style={{ color: clr, fontWeight: 700 }}>{v}</span>
		</div>
	);
}
