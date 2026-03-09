import type {
	BuildingDefs,
	Footprint,
	Grid,
	GridCell,
	OptimizerResult,
} from "./types";

type ObjectiveConfig = {
	primaryResource: string;
};

type ObjectiveMetrics = {
	net: number;
	tiles: number;
};

const SCORE_EPSILON = 1e-9;

function defaultObjective(): ObjectiveConfig {
	return { primaryResource: "food" };
}

function scoreFromMetrics(metrics: ObjectiveMetrics): number {
	return metrics.tiles > 0 ? metrics.net / metrics.tiles : 0;
}

function formatScore(value: number): string {
	return value.toFixed(2);
}

function buildingNetTarget(defs: BuildingDefs, type: string, objective: ObjectiveConfig): number {
	const def = defs[type];
	if (!def) return 0;
	return (
		(def.production?.[objective.primaryResource] || 0) -
		(def.consumption?.[objective.primaryResource] || 0)
	);
}

function buildingObjective(defs: BuildingDefs, type: string, objective: ObjectiveConfig): number {
	const { w, h } = getFp(defs, type);
	return buildingNetTarget(defs, type, objective) / (w * h);
}

export const getFp = (defs: BuildingDefs, t: string): Footprint => {
	const b = defs[t];
	return b
		? { w: b.footprint?.w || 1, h: b.footprint?.h || 1 }
		: { w: 1, h: 1 };
};

function makeGrid(width: number, height: number): Grid {
	return Array.from({ length: height }, () => Array<GridCell | null>(width).fill(null));
}

function placeBuilding(
	grid: Grid,
	defs: BuildingDefs,
	type: string,
	r: number,
	c: number,
): void {
	const { w, h } = getFp(defs, type);
	for (let dr = 0; dr < h; dr++) {
		for (let dc = 0; dc < w; dc++) {
			grid[r + dr][c + dc] = { type, anchor: [r, c] };
		}
	}
}

function removeBuilding(grid: Grid, defs: BuildingDefs, r: number, c: number): void {
	const cell = grid[r][c];
	if (!cell || cell.type === "road") return;
	const { w, h } = getFp(defs, cell.type);
	for (let dr = 0; dr < h; dr++) {
		for (let dc = 0; dc < w; dc++) {
			grid[r + dr][c + dc] = null;
		}
	}
}

function countInRadius(
	grid: Grid,
	targetType: string,
	r: number,
	c: number,
	bw: number,
	bh: number,
	radius: number,
	selfAnchor?: [number, number],
): number {
	const H = grid.length;
	const W = grid[0].length;
	const seen = new Set<number>();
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
			) {
				continue;
			}
			let minD = Infinity;
			for (let br = r; br < r + bh; br++) {
				for (let bc = c; bc < c + bw; bc++) {
					minD = Math.min(minD, Math.max(Math.abs(nr - br), Math.abs(nc - bc)));
				}
			}
			if (minD <= radius) count++;
		}
	}
	return count;
}

function nearestRoadDist(
	grid: Grid,
	r: number,
	c: number,
	bw: number,
	bh: number,
): number {
	const H = grid.length;
	const W = grid[0].length;
	let best = Infinity;
	for (let nr = 0; nr < H; nr++) {
		for (let nc = 0; nc < W; nc++) {
			const cell = grid[nr][nc];
			if (!cell || cell.type !== "road") continue;
			for (let br = r; br < r + bh; br++) {
				for (let bc = c; bc < c + bw; bc++) {
					best = Math.min(best, Math.max(Math.abs(nr - br), Math.abs(nc - bc)));
				}
			}
			if (best <= 1) return best;
		}
	}
	return best;
}

function checkOp(
	actual: number,
	op: "=" | "==" | ">=" | "<=" | ">" | "<",
	expected: number,
): boolean {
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

function meetsRequirements(
	grid: Grid,
	defs: BuildingDefs,
	type: string,
	r: number,
	c: number,
): boolean {
	const def = defs[type];
	if (!def) return false;
	const { w, h } = getFp(defs, type);
	if (!def.requirements) return true;
	for (const req of def.requirements) {
		if (req.type === "count") {
			const cnt = countInRadius(grid, req.target, r, c, w, h, req.radius, [r, c]);
			if (!checkOp(cnt, req.operator, req.value)) return false;
			continue;
		}
		if (req.type === "environment") continue;
		return false;
	}
	return true;
}

export function isActive(
	grid: Grid,
	defs: BuildingDefs,
	type: string,
	r: number,
	c: number,
): boolean {
	const def = defs[type];
	if (!def) return false;
	const { w, h } = getFp(defs, type);
	if (def.constraints?.road_distance_max != null) {
		if (nearestRoadDist(grid, r, c, w, h) > def.constraints.road_distance_max) {
			return false;
		}
	}
	return true;
}

function getMaxRadius(defs: BuildingDefs): number {
	let mx = 0;
	for (const def of Object.values(defs)) {
		if (def.requirements) {
			for (const req of def.requirements) mx = Math.max(mx, req.radius);
		}
		if (def.constraints?.road_distance_max) {
			mx = Math.max(mx, def.constraints.road_distance_max);
		}
	}
	return Math.max(mx, 1);
}

function objectiveMetricsInWindow(
	grid: Grid,
	defs: BuildingDefs,
	objective: ObjectiveConfig,
	r: number,
	c: number,
	radius: number,
): ObjectiveMetrics {
	const H = grid.length;
	const W = grid[0].length;
	const seen = new Set<number>();
	const metrics: ObjectiveMetrics = { net: 0, tiles: 0 };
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
				const fp = getFp(defs, cell.type);
				metrics.net += buildingNetTarget(defs, cell.type, objective);
				metrics.tiles += fp.w * fp.h;
			}
		}
	}
	return metrics;
}

function cloneGrid(grid: Grid): Grid {
	return grid.map((row) =>
		row.map((cell) => (cell ? { type: cell.type, anchor: [...cell.anchor] as [number, number] } : null)),
	);
}

function stabilizeGrid(grid: Grid, defs: BuildingDefs): boolean {
	let changed = false;
	for (;;) {
		const toRemove: Array<[number, number]> = [];
		const seen = new Set<number>();
		for (let r = 0; r < grid.length; r++) {
			for (let c = 0; c < grid[0].length; c++) {
				const cell = grid[r][c];
				if (!cell || cell.type === "road") continue;
				const key = cell.anchor[0] * 10000 + cell.anchor[1];
				if (seen.has(key)) continue;
				seen.add(key);
				if (
					!meetsRequirements(grid, defs, cell.type, cell.anchor[0], cell.anchor[1]) ||
					!isActive(grid, defs, cell.type, cell.anchor[0], cell.anchor[1])
				) {
					toRemove.push(cell.anchor);
				}
			}
		}
		if (toRemove.length === 0) return changed;
		changed = true;
		for (const [r, c] of toRemove) removeBuilding(grid, defs, r, c);
	}
}

function stabilizedNeighborhoodScore(
	grid: Grid,
	defs: BuildingDefs,
	objective: ObjectiveConfig,
	r: number,
	c: number,
	radius: number,
): number {
	const sim = cloneGrid(grid);
	stabilizeGrid(sim, defs);
	return scoreFromMetrics(objectiveMetricsInWindow(sim, defs, objective, r, c, radius));
}

function canPlaceOnEmpty(
	grid: Grid,
	defs: BuildingDefs,
	type: string,
	r: number,
	c: number,
	width: number,
	height: number,
): boolean {
	const fp = getFp(defs, type);
	if (r + fp.h > height || c + fp.w > width) return false;
	for (let dr = 0; dr < fp.h; dr++) {
		for (let dc = 0; dc < fp.w; dc++) {
			if (grid[r + dr][c + dc] !== null) return false;
		}
	}
	placeBuilding(grid, defs, type, r, c);
	const allowed = meetsRequirements(grid, defs, type, r, c);
	removeBuilding(grid, defs, r, c);
	if (!allowed) return false;
	return true;
}

function fillEmptyPlacements(
	grid: Grid,
	defs: BuildingDefs,
	objective: ObjectiveConfig,
	width: number,
	height: number,
	types: string[],
	maxR: number,
): number {
	let placements = 0;
	let improved = true;
	while (improved) {
		improved = false;
		for (let r = 0; r < height; r++) {
			for (let c = 0; c < width; c++) {
				if (grid[r][c] !== null) continue;
				let bestType: string | null = null;
				let bestDelta = 0;
				for (const type of types) {
					if (!canPlaceOnEmpty(grid, defs, type, r, c, width, height)) continue;
					const fp = getFp(defs, type);
					const evalR = maxR + Math.max(fp.w, fp.h);
					const before = stabilizedNeighborhoodScore(grid, defs, objective, r, c, evalR);
					placeBuilding(grid, defs, type, r, c);
					const after = stabilizedNeighborhoodScore(grid, defs, objective, r, c, evalR);
					removeBuilding(grid, defs, r, c);
					const delta = after - before;
					if (delta > bestDelta + SCORE_EPSILON) {
						bestDelta = delta;
						bestType = type;
					}
				}
				if (!bestType) continue;
				placeBuilding(grid, defs, bestType, r, c);
				stabilizeGrid(grid, defs);
				placements++;
				improved = true;
			}
		}
	}
	return placements;
}

function totalMetrics(
	grid: Grid,
	defs: BuildingDefs,
	objective: ObjectiveConfig,
	width: number,
	height: number,
): ObjectiveMetrics {
	const metrics: ObjectiveMetrics = { net: 0, tiles: 0 };
	const seen = new Set<number>();
	for (let r = 0; r < height; r++) {
		for (let c = 0; c < width; c++) {
			const cell = grid[r][c];
			if (!cell || cell.type === "road") continue;
			const key = cell.anchor[0] * 10000 + cell.anchor[1];
			if (seen.has(key)) continue;
			seen.add(key);
			if (isActive(grid, defs, cell.type, cell.anchor[0], cell.anchor[1])) {
				const fp = getFp(defs, cell.type);
				metrics.net += buildingNetTarget(defs, cell.type, objective);
				metrics.tiles += fp.w * fp.h;
			}
		}
	}
	return metrics;
}

function stabilizedTotalMetrics(
	grid: Grid,
	defs: BuildingDefs,
	objective: ObjectiveConfig,
	width: number,
	height: number,
): ObjectiveMetrics {
	const sim = cloneGrid(grid);
	stabilizeGrid(sim, defs);
	return totalMetrics(sim, defs, objective, width, height);
}

function fillPositiveNetPlacements(
	grid: Grid,
	defs: BuildingDefs,
	objective: ObjectiveConfig,
	width: number,
	height: number,
	types: string[],
): number {
	let placements = 0;
	let improved = true;
	while (improved) {
		improved = false;
		let beforeMetrics = stabilizedTotalMetrics(grid, defs, objective, width, height);
		for (let r = 0; r < height; r++) {
			for (let c = 0; c < width; c++) {
				if (grid[r][c] !== null) continue;
				let bestType: string | null = null;
				let bestNetDelta = 0;
				let bestScoreDelta = -Infinity;
				for (const type of types) {
					if (buildingNetTarget(defs, type, objective) <= 0) continue;
					if (!canPlaceOnEmpty(grid, defs, type, r, c, width, height)) continue;
					placeBuilding(grid, defs, type, r, c);
					const afterMetrics = stabilizedTotalMetrics(grid, defs, objective, width, height);
					removeBuilding(grid, defs, r, c);
					const netDelta = afterMetrics.net - beforeMetrics.net;
					const scoreDelta = scoreFromMetrics(afterMetrics) - scoreFromMetrics(beforeMetrics);
					if (
						netDelta > bestNetDelta ||
						(netDelta === bestNetDelta && scoreDelta > bestScoreDelta + SCORE_EPSILON)
					) {
						bestNetDelta = netDelta;
						bestScoreDelta = scoreDelta;
						bestType = type;
					}
				}
				if (!bestType || bestNetDelta <= 0) continue;
				placeBuilding(grid, defs, bestType, r, c);
				stabilizeGrid(grid, defs);
				beforeMetrics = stabilizedTotalMetrics(grid, defs, objective, width, height);
				placements++;
				improved = true;
			}
		}
	}
	return placements;
}

function placeRoads(grid: Grid, defs: BuildingDefs): void {
	let minDist = Infinity;
	for (const def of Object.values(defs)) {
		if (def.constraints?.road_distance_max != null) {
			minDist = Math.min(minDist, def.constraints.road_distance_max);
		}
	}
	if (minDist === Infinity) return;
	const H = grid.length;
	const W = grid[0].length;
	const spacing = 2 * minDist + 1;
	for (let r = minDist; r < H; r += spacing) {
		for (let c = 0; c < W; c++) grid[r][c] = { type: "road", anchor: [r, c] };
	}
}

export function runOptimizer(
	width: number,
	height: number,
	defs: BuildingDefs,
): OptimizerResult {
	const grid = makeGrid(width, height);
	const objective = defaultObjective();
	const maxR = getMaxRadius(defs);
	const types = Object.keys(defs);
	const log: string[] = [];
	const addLog = (m: string) => log.push(m);

	const types1x1 = types.filter(
		(t) => getFp(defs, t).w === 1 && getFp(defs, t).h === 1,
	);
	const noReq1x1 = types1x1
		.filter((t) => !defs[t].requirements || defs[t].requirements?.length === 0)
		.sort((a, b) => buildingObjective(defs, b, objective) - buildingObjective(defs, a, objective));
	const bigTypes = types
		.filter((t) => getFp(defs, t).w > 1 || getFp(defs, t).h > 1)
		.sort((a, b) => buildingObjective(defs, b, objective) - buildingObjective(defs, a, objective));
	const allTypes = [...bigTypes, ...types1x1];

	addLog("Phase 0: Roads");
	placeRoads(grid, defs);

	const bestBase = noReq1x1[0];
	if (bestBase) {
		addLog(
			`Phase 1: Fill base -> ${bestBase} (${formatScore(buildingNetTarget(defs, bestBase, objective))} net ${objective.primaryResource}/tile)`,
		);
		for (let r = 0; r < height; r++) {
			for (let c = 0; c < width; c++) {
				if (grid[r][c] === null) placeBuilding(grid, defs, bestBase, r, c);
			}
		}
	} else {
		addLog("Phase 1: No eligible 1x1 base building found");
	}
	stabilizeGrid(grid, defs);

	const totalScore = (): number => {
		return scoreFromMetrics(stabilizedTotalMetrics(grid, defs, objective, width, height));
	};

	addLog(`  Base score: ${formatScore(totalScore())}`);
	addLog("Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)");

	let pass = 0;
	let improved = true;

	while (improved && pass < 120) {
		improved = false;
		pass++;

		for (let r = 0; r < height; r++) {
			for (let c = 0; c < width; c++) {
				const cell = grid[r][c];
				if (!cell || cell.type === "road") continue;
				if (cell.anchor[0] !== r || cell.anchor[1] !== c) continue;
				const { w, h } = getFp(defs, cell.type);
				if (w !== 1 || h !== 1) continue;

				const oldType = cell.type;
				const before = stabilizedNeighborhoodScore(grid, defs, objective, r, c, maxR);
				let bestDelta = 0;
				let bestType: string | null = null;

				for (const nt of types1x1) {
					if (nt === oldType) continue;
					grid[r][c] = { type: nt, anchor: [r, c] };
					if (!meetsRequirements(grid, defs, nt, r, c)) continue;
					const delta =
						stabilizedNeighborhoodScore(grid, defs, objective, r, c, maxR) - before;
					if (delta > bestDelta + SCORE_EPSILON) {
						bestDelta = delta;
						bestType = nt;
					}
				}
				grid[r][c] = { type: oldType, anchor: [r, c] };
				if (bestType) {
					grid[r][c] = { type: bestType, anchor: [r, c] };
					stabilizeGrid(grid, defs);
					improved = true;
				}
			}
		}

		for (const bType of bigTypes) {
			const bFp = getFp(defs, bType);
			for (let r = 0; r <= height - bFp.h; r++) {
				for (let c = 0; c <= width - bFp.w; c++) {
					let canReplace = true;
					const saved: Array<GridCell | null> = [];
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
							if (cell.anchor[0] !== r + dr || cell.anchor[1] !== c + dc) {
								canReplace = false;
							}
						}
					}
					if (!canReplace) continue;

					const evalR = maxR + Math.max(bFp.w, bFp.h);
					const before = stabilizedNeighborhoodScore(grid, defs, objective, r, c, evalR);

					for (let dr = 0; dr < bFp.h; dr++) {
						for (let dc = 0; dc < bFp.w; dc++) grid[r + dr][c + dc] = null;
					}
					placeBuilding(grid, defs, bType, r, c);
					if (!meetsRequirements(grid, defs, bType, r, c)) {
						let i = 0;
						for (let dr = 0; dr < bFp.h; dr++) {
							for (let dc = 0; dc < bFp.w; dc++) {
								grid[r + dr][c + dc] = saved[i++];
							}
						}
						continue;
					}
					const after = stabilizedNeighborhoodScore(grid, defs, objective, r, c, evalR);

					if (after > before + SCORE_EPSILON) {
						stabilizeGrid(grid, defs);
						improved = true;
					} else {
						let i = 0;
						for (let dr = 0; dr < bFp.h; dr++) {
							for (let dc = 0; dc < bFp.w; dc++) {
								grid[r + dr][c + dc] = saved[i++];
							}
						}
					}
				}
			}
		}

		const filled = fillEmptyPlacements(grid, defs, objective, width, height, allTypes, maxR);
		if (filled > 0) improved = true;

		if (pass % 3 === 0) addLog(`  Pass ${pass}: ${formatScore(totalScore())}`);
	}
	addLog(`  Converged after ${pass} passes -> ${formatScore(totalScore())}`);

	addLog("Phase 3: Pairwise swaps");
	let swapCount = 0;
	let swapRound = 0;
	let swapImproved = true;
	while (swapImproved && swapRound < 6) {
		swapImproved = false;
		swapRound++;
		for (let r1 = 0; r1 < height; r1++) {
			for (let c1 = 0; c1 < width; c1++) {
				const a = grid[r1][c1];
				if (
					!a ||
					a.type === "road" ||
					a.anchor[0] !== r1 ||
					a.anchor[1] !== c1
				) {
					continue;
				}
				if (getFp(defs, a.type).w !== 1) continue;

				const sr = Math.min(maxR, 8);
				for (
					let r2 = Math.max(0, r1 - sr);
					r2 <= Math.min(height - 1, r1 + sr);
					r2++
				) {
					for (
						let c2 = Math.max(0, c1 - sr);
						c2 <= Math.min(width - 1, c1 + sr);
						c2++
					) {
						if (r2 === r1 && c2 <= c1) continue;
						const b = grid[r2][c2];
						if (!b || b.type === "road" || b.type === a.type) continue;
						if (b.anchor[0] !== r2 || b.anchor[1] !== c2) continue;
						if (getFp(defs, b.type).w !== 1) continue;

						const evalR = maxR + Math.max(Math.abs(r2 - r1), Math.abs(c2 - c1));
						const mr = Math.floor((r1 + r2) / 2);
						const mc = Math.floor((c1 + c2) / 2);
						const before = stabilizedNeighborhoodScore(grid, defs, objective, mr, mc, evalR);

						const aType = a.type;
						const bType = b.type;
						grid[r1][c1] = { type: bType, anchor: [r1, c1] };
						grid[r2][c2] = { type: aType, anchor: [r2, c2] };
						const after = stabilizedNeighborhoodScore(grid, defs, objective, mr, mc, evalR);

						if (after > before + SCORE_EPSILON) {
							stabilizeGrid(grid, defs);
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
	addLog(`  ${swapCount} swaps -> ${totalScore()}`);

	addLog("Phase 4: Final cleanup");
	let fr = 0;
	for (let r = 0; r < height; r++) {
		for (let c = 0; c < width; c++) {
			const cell = grid[r][c];
			if (
				!cell ||
				cell.type === "road" ||
				cell.anchor[0] !== r ||
				cell.anchor[1] !== c
			) {
				continue;
			}
			if (getFp(defs, cell.type).w !== 1) continue;

			const oldType = cell.type;
			const before = stabilizedNeighborhoodScore(grid, defs, objective, r, c, maxR);
			let bestD = 0;
			let bestT: string | null = null;
			for (const nt of types1x1) {
				if (nt === oldType) continue;
				grid[r][c] = { type: nt, anchor: [r, c] };
				if (!meetsRequirements(grid, defs, nt, r, c)) continue;
				const d = stabilizedNeighborhoodScore(grid, defs, objective, r, c, maxR) - before;
				if (d > bestD + SCORE_EPSILON) {
					bestD = d;
					bestT = nt;
				}
			}
			grid[r][c] = { type: oldType, anchor: [r, c] };
			if (bestT) {
				grid[r][c] = { type: bestT, anchor: [r, c] };
				stabilizeGrid(grid, defs);
				fr++;
			}
		}
	}
	const refilled = fillEmptyPlacements(grid, defs, objective, width, height, allTypes, maxR);
	stabilizeGrid(grid, defs);
	const saturated = fillPositiveNetPlacements(grid, defs, objective, width, height, allTypes);
	stabilizeGrid(grid, defs);
	addLog(`  ${fr} final replacements, ${refilled} refills, ${saturated} saturations -> ${formatScore(totalScore())}`);
	addLog("Done");

	return { grid, log, score: totalScore() };
}
