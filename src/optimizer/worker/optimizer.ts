// Frontend optimizer implementation used by the web worker.

export type ResourceMap = Record<string, number>;
export type Footprint = { w: number; h: number };

export type BuildingRequirement = {
	type: string;
	target: string;
	radius: number;
	operator: string;
	value: number;
};

export type BuildingConstraints = { road_distance_max?: number };

export type BuildingDef = {
	footprint?: Footprint;
	production?: ResourceMap;
	consumption?: ResourceMap;
	storage?: ResourceMap;
	constraints?: BuildingConstraints;
	requirements?: BuildingRequirement[];
	residents?: number;
	happiness?: number;
};

export type BuildingDefs = Record<string, BuildingDef>;
export type GridCell = { type: string; anchor: [number, number] };
export type Grid = Array<Array<GridCell | null>>;

export type ResultStats = {
	production: ResourceMap;
	consumption: ResourceMap;
	storage: ResourceMap;
	residents: number;
	happiness: number;
	active: number;
	inactive: number;
	tiles: number;
	roadTiles: number;
};

export type ResultCount = { type: string; count: number; active: number };

export type BuildingState = {
	type: string;
	anchor: [number, number];
	footprint: Footprint;
	active: boolean;
};

export type Result = {
	grid: Grid;
	log: string[];
	score: number;
	stats: ResultStats;
	counts: ResultCount[];
	buildingStates: BuildingState[];
};

// ---- internal types ----

type ObjectiveConfig = { primaryResource: string };
type ObjectiveMetrics = { net: number; tiles: number };
type Meta = { fp: Footprint; netTarget: number; objective: number };

type Prepared = {
	defs: BuildingDefs;
	metaByKey: Record<string, Meta>;
	maxRadius: number;
	objective: ObjectiveConfig;
};

type AnchorSnapshot = { exists: boolean; typ: string };

type TrialTxn = {
	startMetrics: ObjectiveMetrics;
	touchedCells: Map<number, GridCell | null>;
	touchedAnchors: Map<number, AnchorSnapshot>;
};

// ---- helpers ----

function defaultObjective(): ObjectiveConfig {
	return { primaryResource: "food" };
}

function formatScore(score: number): string {
	return score.toFixed(2);
}

function compareMetrics(a: ObjectiveMetrics, b: ObjectiveMetrics): number {
	if (a.net !== b.net) return a.net > b.net ? 1 : -1;
	if (a.tiles !== b.tiles) return a.tiles > b.tiles ? 1 : -1;
	if (a.tiles === 0 || b.tiles === 0) return 0;
	const left = a.net * b.tiles;
	const right = b.net * a.tiles;
	if (left > right) return 1;
	if (left < right) return -1;
	return 0;
}

function compareBuildingMeta(a: Meta, b: Meta): number {
	return compareMetrics(
		{ net: a.netTarget, tiles: a.fp.w * a.fp.h },
		{ net: b.netTarget, tiles: b.fp.w * b.fp.h },
	);
}

function anchorKey(r: number, c: number): number {
	return r * 10000 + c;
}

function decodeAnchor(key: number): [number, number] {
	return [Math.floor(key / 10000), key % 10000];
}

function checkOp(actual: number, op: string, expected: number): boolean {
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

function rectanglesWithinRadius(
	r1: number,
	c1: number,
	w1: number,
	h1: number,
	r2: number,
	c2: number,
	w2: number,
	h2: number,
	radius: number,
): boolean {
	const b1r = r1 + h1 - 1;
	const b1c = c1 + w1 - 1;
	const b2r = r2 + h2 - 1;
	const b2c = c2 + w2 - 1;
	let dr = 0;
	if (r2 > b1r) dr = r2 - b1r;
	else if (r1 > b2r) dr = r1 - b2r;
	let dc = 0;
	if (c2 > b1c) dc = c2 - b1c;
	else if (c1 > b2c) dc = c1 - b2c;
	return Math.max(dr, dc) <= radius;
}

function normalizeDefs(raw: BuildingDefs): BuildingDefs {
	if (Object.keys(raw).length === 0) {
		throw new Error("defs must not be empty");
	}
	const out: BuildingDefs = {};
	for (const [key, def] of Object.entries(raw)) {
		if (def.footprint && (def.footprint.w <= 0 || def.footprint.h <= 0)) {
			throw new Error(`invalid footprint for ${key}`);
		}
		for (const req of def.requirements ?? []) {
			if (!req.type || !req.target) {
				throw new Error(`invalid requirement for ${key}`);
			}
			if (req.radius < 0) {
				throw new Error(`invalid radius for ${key}`);
			}
		}
		out[key] = def;
	}
	return out;
}

function prepareDefs(defs: BuildingDefs): Prepared {
	const objective = defaultObjective();
	const metaByKey: Record<string, Meta> = {};
	let maxRadius = 1;
	for (const [key, def] of Object.entries(defs)) {
		const fp: Footprint = def.footprint ? { ...def.footprint } : { w: 1, h: 1 };
		const netTarget =
			(def.production?.[objective.primaryResource] ?? 0) -
			(def.consumption?.[objective.primaryResource] ?? 0);
		metaByKey[key] = {
			fp,
			netTarget,
			objective: netTarget / (fp.w * fp.h),
		};
		for (const req of def.requirements ?? []) {
			if (req.radius > maxRadius) maxRadius = req.radius;
		}
		if (
			def.constraints?.road_distance_max != null &&
			def.constraints.road_distance_max > maxRadius
		) {
			maxRadius = def.constraints.road_distance_max;
		}
	}
	return { defs, metaByKey, maxRadius, objective };
}

function getFootprint(p: Prepared, buildingType: string): Footprint {
	return p.metaByKey[buildingType]?.fp ?? { w: 1, h: 1 };
}

function makeGrid(width: number, height: number): Grid {
	const grid: Grid = [];
	for (let r = 0; r < height; r++) {
		grid.push(new Array<GridCell | null>(width).fill(null));
	}
	return grid;
}

function cloneGrid(grid: Grid): Grid {
	return grid.map((row) =>
		row.map((cell) =>
			cell === null
				? null
				: { type: cell.type, anchor: [cell.anchor[0], cell.anchor[1]] },
		),
	);
}

const INT_MAX = Number.MAX_SAFE_INTEGER;

// ---- optimizer state ----

class OptimizerState {
	p: Prepared;
	width: number;
	height: number;
	grid: Grid;
	anchors: Map<number, string>;
	typeAnchors: Map<string, Set<number>>;
	metrics: ObjectiveMetrics;
	roadDist: number[][];
	collectSeen: Map<number, number>;
	collectMark: number;

	constructor(width: number, height: number, p: Prepared) {
		this.p = p;
		this.width = width;
		this.height = height;
		this.grid = makeGrid(width, height);
		this.anchors = new Map();
		this.typeAnchors = new Map();
		this.metrics = { net: 0, tiles: 0 };
		this.roadDist = Array.from({ length: height }, () =>
			new Array<number>(width).fill(INT_MAX),
		);
		this.collectSeen = new Map();
		this.collectMark = 0;
	}

	score(): number {
		return this.metrics.net;
	}

	beginTrial(): TrialTxn {
		return {
			startMetrics: { ...this.metrics },
			touchedCells: new Map(),
			touchedAnchors: new Map(),
		};
	}

	private markCell(tx: TrialTxn, r: number, c: number): void {
		const key = anchorKey(r, c);
		if (tx.touchedCells.has(key)) return;
		tx.touchedCells.set(key, this.grid[r][c]);
	}

	private markAnchor(tx: TrialTxn, key: number): void {
		if (tx.touchedAnchors.has(key)) return;
		const typ = this.anchors.get(key);
		tx.touchedAnchors.set(key, { exists: typ !== undefined, typ: typ ?? "" });
	}

	rollback(tx: TrialTxn): void {
		for (const [key, snapshot] of tx.touchedAnchors) {
			const current = this.anchors.get(key);
			if (current !== undefined) {
				this.anchors.delete(key);
				this.typeAnchors.get(current)?.delete(key);
			}
			if (snapshot.exists) {
				this.anchors.set(key, snapshot.typ);
				if (!this.typeAnchors.has(snapshot.typ)) {
					this.typeAnchors.set(snapshot.typ, new Set());
				}
				this.typeAnchors.get(snapshot.typ)!.add(key);
			}
		}
		for (const [key, cell] of tx.touchedCells) {
			const [r, c] = decodeAnchor(key);
			this.grid[r][c] = cell;
		}
		this.metrics = tx.startMetrics;
	}

	private setCell(
		tx: TrialTxn | null,
		r: number,
		c: number,
		cell: GridCell | null,
	): void {
		if (tx !== null) this.markCell(tx, r, c);
		this.grid[r][c] = cell;
	}

	addBuilding(
		tx: TrialTxn | null,
		buildingType: string,
		r: number,
		c: number,
	): void {
		const key = anchorKey(r, c);
		if (tx !== null) this.markAnchor(tx, key);
		this.anchors.set(key, buildingType);
		if (!this.typeAnchors.has(buildingType)) {
			this.typeAnchors.set(buildingType, new Set());
		}
		this.typeAnchors.get(buildingType)!.add(key);
		const meta = this.p.metaByKey[buildingType];
		this.metrics.net += meta.netTarget;
		this.metrics.tiles += meta.fp.w * meta.fp.h;
		const anchor: [number, number] = [r, c];
		for (let dr = 0; dr < meta.fp.h; dr++) {
			for (let dc = 0; dc < meta.fp.w; dc++) {
				this.setCell(tx, r + dr, c + dc, { type: buildingType, anchor });
			}
		}
	}

	removeAnchor(tx: TrialTxn | null, key: number): void {
		const buildingType = this.anchors.get(key);
		if (buildingType === undefined) return;
		if (tx !== null) this.markAnchor(tx, key);
		this.anchors.delete(key);
		this.typeAnchors.get(buildingType)?.delete(key);
		const [r, c] = decodeAnchor(key);
		const fp = this.p.metaByKey[buildingType].fp;
		this.metrics.net -= this.p.metaByKey[buildingType].netTarget;
		this.metrics.tiles -= fp.w * fp.h;
		for (let dr = 0; dr < fp.h; dr++) {
			for (let dc = 0; dc < fp.w; dc++) {
				this.setCell(tx, r + dr, c + dc, null);
			}
		}
	}

	placeRoads(): void {
		let minDist = INT_MAX;
		for (const def of Object.values(this.p.defs)) {
			if (
				def.constraints?.road_distance_max != null &&
				def.constraints.road_distance_max < minDist
			) {
				minDist = def.constraints.road_distance_max;
			}
		}
		if (minDist === INT_MAX) return;
		const spacing = 2 * minDist + 1;
		for (let r = minDist; r < this.height; r += spacing) {
			for (let c = 0; c < this.width; c++) {
				this.grid[r][c] = { type: "road", anchor: [r, c] };
			}
		}
		this.rebuildRoadDistances();
	}

	rebuildRoadDistances(): void {
		const roads: [number, number][] = [];
		for (let r = 0; r < this.height; r++) {
			for (let c = 0; c < this.width; c++) {
				if (this.grid[r][c]?.type === "road") {
					roads.push([r, c]);
				}
			}
		}
		for (let r = 0; r < this.height; r++) {
			for (let c = 0; c < this.width; c++) {
				let best = INT_MAX;
				for (const [rr, rc] of roads) {
					const d = Math.max(Math.abs(rr - r), Math.abs(rc - c));
					if (d < best) best = d;
				}
				this.roadDist[r][c] = best;
			}
		}
	}

	private countInRadius(
		targetType: string,
		r: number,
		c: number,
		bw: number,
		bh: number,
		radius: number,
		selfKey: number,
	): number {
		const targets = this.typeAnchors.get(targetType);
		if (!targets || targets.size === 0) return 0;
		const targetFp = getFootprint(this.p, targetType);
		let count = 0;
		for (const key of targets) {
			if (key === selfKey) continue;
			const [tr, tc] = decodeAnchor(key);
			if (
				rectanglesWithinRadius(
					r,
					c,
					bw,
					bh,
					tr,
					tc,
					targetFp.w,
					targetFp.h,
					radius,
				)
			) {
				count++;
			}
		}
		return count;
	}

	private nearestRoadDist(
		r: number,
		c: number,
		bw: number,
		bh: number,
	): number {
		let best = INT_MAX;
		for (let br = r; br < r + bh; br++) {
			for (let bc = c; bc < c + bw; bc++) {
				if (this.roadDist[br][bc] < best) best = this.roadDist[br][bc];
			}
		}
		return best;
	}

	meetsRequirements(buildingType: string, r: number, c: number): boolean {
		const def = this.p.defs[buildingType];
		if (!def) return false;
		const fp = getFootprint(this.p, buildingType);
		const selfKey = anchorKey(r, c);
		for (const req of def.requirements ?? []) {
			if (req.type === "count") {
				const count = this.countInRadius(
					req.target,
					r,
					c,
					fp.w,
					fp.h,
					req.radius,
					selfKey,
				);
				if (!checkOp(count, req.operator, req.value)) return false;
			} else if (req.type === "environment") {
			} else {
				return false;
			}
		}
		return true;
	}

	isActive(buildingType: string, r: number, c: number): boolean {
		const def = this.p.defs[buildingType];
		if (!def) return false;
		const fp = getFootprint(this.p, buildingType);
		if (def.constraints?.road_distance_max != null) {
			if (
				this.nearestRoadDist(r, c, fp.w, fp.h) >
				def.constraints.road_distance_max
			) {
				return false;
			}
		}
		return true;
	}

	isValidAnchor(key: number): boolean {
		const buildingType = this.anchors.get(key);
		if (buildingType === undefined) return false;
		const [r, c] = decodeAnchor(key);
		return (
			this.meetsRequirements(buildingType, r, c) &&
			this.isActive(buildingType, r, c)
		);
	}

	sorted1x1Anchors(): number[] {
		const keys: number[] = [];
		for (const [key, buildingType] of this.anchors) {
			const fp = getFootprint(this.p, buildingType);
			if (fp.w === 1 && fp.h === 1) keys.push(key);
		}
		keys.sort((a, b) => a - b);
		return keys;
	}

	collectAnchors(
		minR: number,
		minC: number,
		maxR: number,
		maxC: number,
	): number[] {
		minR = Math.max(0, minR);
		minC = Math.max(0, minC);
		maxR = Math.min(this.height - 1, maxR);
		maxC = Math.min(this.width - 1, maxC);
		if (minR > maxR || minC > maxC) return [];
		this.collectMark++;
		if (this.collectMark > 2 ** 31) {
			this.collectSeen = new Map();
			this.collectMark = 1;
		}
		const mark = this.collectMark;
		const keys: number[] = [];
		for (let r = minR; r <= maxR; r++) {
			for (let c = minC; c <= maxC; c++) {
				const cell = this.grid[r][c];
				if (cell === null || cell.type === "road") continue;
				const key = anchorKey(cell.anchor[0], cell.anchor[1]);
				if (this.collectSeen.get(key) === mark) continue;
				this.collectSeen.set(key, mark);
				keys.push(key);
			}
		}
		return keys;
	}

	private enqueueAffected(
		queue: number[],
		queued: Set<number>,
		r: number,
		c: number,
		w: number,
		h: number,
	): void {
		const pad = this.p.maxRadius + Math.max(w, h);
		const keys = this.collectAnchors(
			r - pad,
			c - pad,
			r + h - 1 + pad,
			c + w - 1 + pad,
		);
		for (const key of keys) {
			if (queued.has(key)) continue;
			queued.add(key);
			queue.push(key);
		}
	}

	private affectedSeedsForBounds(
		minR: number,
		minC: number,
		maxR: number,
		maxC: number,
	): number[] {
		if (minR > maxR || minC > maxC) return [];
		return this.collectAnchors(
			minR - this.p.maxRadius,
			minC - this.p.maxRadius,
			maxR + this.p.maxRadius,
			maxC + this.p.maxRadius,
		);
	}

	stabilizeBounds(
		tx: TrialTxn | null,
		minR: number,
		minC: number,
		maxR: number,
		maxC: number,
	): void {
		this.stabilizeFrom(tx, this.affectedSeedsForBounds(minR, minC, maxR, maxC));
	}

	stabilizeFrom(tx: TrialTxn | null, seeds: number[]): void {
		const queue: number[] = [];
		const queued = new Set<number>();
		for (const key of seeds) {
			if (!this.anchors.has(key)) continue;
			if (queued.has(key)) continue;
			queued.add(key);
			queue.push(key);
		}
		while (queue.length > 0) {
			const key = queue.pop()!;
			queued.delete(key);
			const buildingType = this.anchors.get(key);
			if (buildingType === undefined) continue;
			if (this.isValidAnchor(key)) continue;
			const [r, c] = decodeAnchor(key);
			const fp = getFootprint(this.p, buildingType);
			this.removeAnchor(tx, key);
			this.enqueueAffected(queue, queued, r, c, fp.w, fp.h);
		}
	}

	stabilizeAll(tx: TrialTxn | null): void {
		this.stabilizeFrom(tx, Array.from(this.anchors.keys()));
	}

	canPlaceOnEmpty(buildingType: string, r: number, c: number): boolean {
		const fp = getFootprint(this.p, buildingType);
		if (r + fp.h > this.height || c + fp.w > this.width) return false;
		for (let dr = 0; dr < fp.h; dr++) {
			for (let dc = 0; dc < fp.w; dc++) {
				if (this.grid[r + dr][c + dc] !== null) return false;
			}
		}
		return (
			this.meetsRequirements(buildingType, r, c) &&
			this.isActive(buildingType, r, c)
		);
	}

	canReplaceAnchorWith(key: number, nextType: string): boolean {
		const currentType = this.anchors.get(key);
		if (currentType === undefined) return false;
		const [r, c] = decodeAnchor(key);
		const currentFp = getFootprint(this.p, currentType);
		const nextFp = getFootprint(this.p, nextType);
		if (r + nextFp.h > this.height || c + nextFp.w > this.width) return false;
		for (let dr = 0; dr < nextFp.h; dr++) {
			for (let dc = 0; dc < nextFp.w; dc++) {
				const cell = this.grid[r + dr][c + dc];
				if (cell === null) continue;
				if (
					cell.type === "road" ||
					anchorKey(cell.anchor[0], cell.anchor[1]) !== key
				)
					return false;
			}
		}
		for (let dr = nextFp.h; dr < currentFp.h; dr++) {
			for (let dc = 0; dc < currentFp.w; dc++) {
				const cell = this.grid[r + dr][c + dc];
				if (cell === null) continue;
				if (
					cell.type === "road" ||
					anchorKey(cell.anchor[0], cell.anchor[1]) !== key
				)
					return false;
			}
		}
		for (let dr = 0; dr < Math.min(nextFp.h, currentFp.h); dr++) {
			for (let dc = nextFp.w; dc < currentFp.w; dc++) {
				const cell = this.grid[r + dr][c + dc];
				if (cell === null) continue;
				if (
					cell.type === "road" ||
					anchorKey(cell.anchor[0], cell.anchor[1]) !== key
				)
					return false;
			}
		}
		return (
			this.meetsRequirements(nextType, r, c) && this.isActive(nextType, r, c)
		);
	}

	trialPlace(
		buildingType: string,
		r: number,
		c: number,
	): [ObjectiveMetrics, boolean] {
		const tx = this.beginTrial();
		this.addBuilding(tx, buildingType, r, c);
		const fp = getFootprint(this.p, buildingType);
		this.stabilizeBounds(tx, r, c, r + fp.h - 1, c + fp.w - 1);
		const ok = this.anchors.get(anchorKey(r, c)) === buildingType;
		const metrics = { ...this.metrics };
		this.rollback(tx);
		return [metrics, ok];
	}

	commitPlace(buildingType: string, r: number, c: number): boolean {
		this.addBuilding(null, buildingType, r, c);
		const fp = getFootprint(this.p, buildingType);
		this.stabilizeBounds(null, r, c, r + fp.h - 1, c + fp.w - 1);
		return this.anchors.get(anchorKey(r, c)) === buildingType;
	}

	trialReplaceOne(key: number, nextType: string): [ObjectiveMetrics, boolean] {
		if (!this.canReplaceAnchorWith(key, nextType))
			return [{ ...this.metrics }, false];
		const currentType = this.anchors.get(key);
		if (currentType === undefined) return [{ ...this.metrics }, false];
		const [r, c] = decodeAnchor(key);
		const currentFp = getFootprint(this.p, currentType);
		const tx = this.beginTrial();
		this.removeAnchor(tx, key);
		this.addBuilding(tx, nextType, r, c);
		const nextFp = getFootprint(this.p, nextType);
		const maxR = Math.max(r + currentFp.h - 1, r + nextFp.h - 1);
		const maxC = Math.max(c + currentFp.w - 1, c + nextFp.w - 1);
		this.stabilizeBounds(tx, r, c, maxR, maxC);
		const ok = this.anchors.get(key) === nextType;
		const metrics = { ...this.metrics };
		this.rollback(tx);
		return [metrics, ok];
	}

	commitReplaceOne(key: number, nextType: string): boolean {
		if (!this.canReplaceAnchorWith(key, nextType)) return false;
		const currentType = this.anchors.get(key);
		if (currentType === undefined) return false;
		const [r, c] = decodeAnchor(key);
		const currentFp = getFootprint(this.p, currentType);
		this.removeAnchor(null, key);
		this.addBuilding(null, nextType, r, c);
		const nextFp = getFootprint(this.p, nextType);
		const maxR = Math.max(r + currentFp.h - 1, r + nextFp.h - 1);
		const maxC = Math.max(c + currentFp.w - 1, c + nextFp.w - 1);
		this.stabilizeBounds(null, r, c, maxR, maxC);
		return this.anchors.get(key) === nextType;
	}

	trialPromote(
		buildingType: string,
		r: number,
		c: number,
		footprintAnchors: number[],
	): [ObjectiveMetrics, boolean] {
		const tx = this.beginTrial();
		for (const key of footprintAnchors) this.removeAnchor(tx, key);
		this.addBuilding(tx, buildingType, r, c);
		const fp = getFootprint(this.p, buildingType);
		this.stabilizeBounds(tx, r, c, r + fp.h - 1, c + fp.w - 1);
		const ok = this.anchors.get(anchorKey(r, c)) === buildingType;
		const metrics = { ...this.metrics };
		this.rollback(tx);
		return [metrics, ok];
	}

	commitPromote(
		buildingType: string,
		r: number,
		c: number,
		footprintAnchors: number[],
	): boolean {
		for (const key of footprintAnchors) this.removeAnchor(null, key);
		this.addBuilding(null, buildingType, r, c);
		const fp = getFootprint(this.p, buildingType);
		this.stabilizeBounds(null, r, c, r + fp.h - 1, c + fp.w - 1);
		return this.anchors.get(anchorKey(r, c)) === buildingType;
	}

	trialSwap(keyA: number, keyB: number): [ObjectiveMetrics, boolean] {
		const typeA = this.anchors.get(keyA);
		const typeB = this.anchors.get(keyB);
		if (typeA === undefined || typeB === undefined)
			return [{ ...this.metrics }, false];
		const [r1, c1] = decodeAnchor(keyA);
		const [r2, c2] = decodeAnchor(keyB);
		const fpA = getFootprint(this.p, typeA);
		const fpB = getFootprint(this.p, typeB);
		const tx = this.beginTrial();
		this.removeAnchor(tx, keyA);
		this.removeAnchor(tx, keyB);
		this.addBuilding(tx, typeB, r1, c1);
		this.addBuilding(tx, typeA, r2, c2);
		const minR = Math.min(r1, r2);
		const minC = Math.min(c1, c2);
		const maxR = Math.max(r1 + fpB.h - 1, r2 + fpA.h - 1);
		const maxC = Math.max(c1 + fpB.w - 1, c2 + fpA.w - 1);
		this.stabilizeBounds(tx, minR, minC, maxR, maxC);
		const ok =
			this.anchors.get(keyA) === typeB && this.anchors.get(keyB) === typeA;
		const metrics = { ...this.metrics };
		this.rollback(tx);
		return [metrics, ok];
	}

	commitSwap(keyA: number, keyB: number): boolean {
		const typeA = this.anchors.get(keyA);
		const typeB = this.anchors.get(keyB);
		if (typeA === undefined || typeB === undefined) return false;
		const [r1, c1] = decodeAnchor(keyA);
		const [r2, c2] = decodeAnchor(keyB);
		const fpA = getFootprint(this.p, typeA);
		const fpB = getFootprint(this.p, typeB);
		this.removeAnchor(null, keyA);
		this.removeAnchor(null, keyB);
		this.addBuilding(null, typeB, r1, c1);
		this.addBuilding(null, typeA, r2, c2);
		const minR = Math.min(r1, r2);
		const minC = Math.min(c1, c2);
		const maxR = Math.max(r1 + fpB.h - 1, r2 + fpA.h - 1);
		const maxC = Math.max(c1 + fpB.w - 1, c2 + fpA.w - 1);
		this.stabilizeBounds(null, minR, minC, maxR, maxC);
		return this.anchors.get(keyA) === typeB && this.anchors.get(keyB) === typeA;
	}

	fillEmptyPlacements(buildingTypes: string[]): number {
		let placements = 0;
		for (;;) {
			let improved = false;
			let currentMetrics = { ...this.metrics };
			for (let r = 0; r < this.height; r++) {
				for (let c = 0; c < this.width; c++) {
					if (this.grid[r][c] !== null) continue;
					let bestType = "";
					let bestMetrics = currentMetrics;
					for (const buildingType of buildingTypes) {
						if (!this.canPlaceOnEmpty(buildingType, r, c)) continue;
						const [metrics, ok] = this.trialPlace(buildingType, r, c);
						if (ok && compareMetrics(metrics, bestMetrics) > 0) {
							bestMetrics = metrics;
							bestType = buildingType;
						}
					}
					if (bestType === "") continue;
					if (this.commitPlace(bestType, r, c)) {
						placements++;
						improved = true;
						currentMetrics = { ...this.metrics };
					}
				}
			}
			if (!improved) return placements;
		}
	}

	fillPositiveNetPlacements(buildingTypes: string[]): number {
		let placements = 0;
		for (;;) {
			let improved = false;
			let currentMetrics = { ...this.metrics };
			for (let r = 0; r < this.height; r++) {
				for (let c = 0; c < this.width; c++) {
					if (this.grid[r][c] !== null) continue;
					let bestType = "";
					let bestMetrics = currentMetrics;
					for (const buildingType of buildingTypes) {
						if ((this.p.metaByKey[buildingType]?.netTarget ?? 0) <= 0) continue;
						if (!this.canPlaceOnEmpty(buildingType, r, c)) continue;
						const [metrics, ok] = this.trialPlace(buildingType, r, c);
						if (ok && compareMetrics(metrics, bestMetrics) > 0) {
							bestMetrics = metrics;
							bestType = buildingType;
						}
					}
					if (bestType === "") continue;
					if (this.commitPlace(bestType, r, c)) {
						placements++;
						improved = true;
						currentMetrics = { ...this.metrics };
					}
				}
			}
			if (!improved) return placements;
		}
	}
}

// ---- result metadata ----

function buildResultMetadata(
	grid: Grid,
	p: Prepared,
	width: number,
	height: number,
): [ResultStats, ResultCount[], BuildingState[]] {
	const state = new OptimizerState(width, height, p);
	state.grid = cloneGrid(grid);
	for (let r = 0; r < height; r++) {
		for (let c = 0; c < width; c++) {
			const cell = grid[r][c];
			if (cell === null || cell.type === "road") continue;
			if (cell.anchor[0] !== r || cell.anchor[1] !== c) continue;
			const key = anchorKey(r, c);
			state.anchors.set(key, cell.type);
			if (!state.typeAnchors.has(cell.type))
				state.typeAnchors.set(cell.type, new Set());
			state.typeAnchors.get(cell.type)!.add(key);
			const meta = p.metaByKey[cell.type];
			if (meta) {
				state.metrics.net += meta.netTarget;
				state.metrics.tiles += meta.fp.w * meta.fp.h;
			}
		}
	}
	state.rebuildRoadDistances();

	const stats: ResultStats = {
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
	const counts: Record<string, ResultCount> = {};
	const buildingStates: BuildingState[] = [];
	const anchorList: [number, number][] = [];

	for (let r = 0; r < height; r++) {
		for (let c = 0; c < width; c++) {
			const cell = grid[r][c];
			if (cell !== null && cell.type === "road") stats.roadTiles++;
			if (cell === null || cell.type === "road") continue;
			if (cell.anchor[0] !== r || cell.anchor[1] !== c) continue;
			anchorList.push([r, c]);
		}
	}
	anchorList.sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));

	for (const [r, c] of anchorList) {
		const buildingType = grid[r][c]!.type;
		const def = p.defs[buildingType];
		const fp = getFootprint(p, buildingType);
		const active = state.isValidAnchor(anchorKey(r, c));

		stats.tiles++;
		if (!counts[buildingType])
			counts[buildingType] = { type: buildingType, count: 0, active: 0 };
		counts[buildingType].count++;

		if (active) {
			stats.active++;
			counts[buildingType].active++;
			for (const [k, v] of Object.entries(def?.production ?? {})) {
				stats.production[k] = (stats.production[k] ?? 0) + v;
			}
			for (const [k, v] of Object.entries(def?.consumption ?? {})) {
				stats.consumption[k] = (stats.consumption[k] ?? 0) + v;
			}
			for (const [k, v] of Object.entries(def?.storage ?? {})) {
				stats.storage[k] = (stats.storage[k] ?? 0) + v;
			}
			stats.residents += def?.residents ?? 0;
			stats.happiness += def?.happiness ?? 0;
		} else {
			stats.inactive++;
		}

		buildingStates.push({
			type: buildingType,
			anchor: [r, c],
			footprint: fp,
			active,
		});
	}

	const countList = Object.values(counts).sort((a, b) =>
		a.count !== b.count ? b.count - a.count : a.type.localeCompare(b.type),
	);
	return [stats, countList, buildingStates];
}

// ---- strategy / base candidates ----

type StrategyCandidate = { label: string; defs: BuildingDefs };
type BaseCandidate = {
	label: string;
	baseBuilding: string;
	defs: BuildingDefs;
};

function buildStrategyCandidates(defs: BuildingDefs): StrategyCandidate[] {
	const keys = Object.keys(defs).sort();
	const dependents: Record<string, string[]> = {};
	for (const [key, def] of Object.entries(defs)) {
		for (const req of def.requirements ?? []) {
			if (req.type !== "count") continue;
			if (!(req.target in defs)) continue;
			if (!dependents[req.target]) dependents[req.target] = [];
			dependents[req.target].push(key);
		}
	}
	for (const target of Object.keys(dependents)) {
		dependents[target].sort();
	}

	const candidates: StrategyCandidate[] = [{ label: "", defs }];
	const seen = new Set<string>();

	for (const key of keys) {
		if (!dependents[key] || dependents[key].length === 0) continue;
		const queue = [key];
		const excluded = new Set<string>();
		while (queue.length > 0) {
			const current = queue.pop()!;
			if (excluded.has(current)) continue;
			excluded.add(current);
			for (const next of dependents[current] ?? []) {
				if (!excluded.has(next)) queue.push(next);
			}
		}
		const excludedKeys = Array.from(excluded).sort();
		if (excludedKeys.length === 0 || excludedKeys.length === keys.length)
			continue;
		const seenKey = excludedKeys.join("|");
		if (seen.has(seenKey)) continue;
		seen.add(seenKey);

		const nextDefs: BuildingDefs = {};
		for (const k of keys) {
			if (!excluded.has(k)) nextDefs[k] = defs[k];
		}
		if (Object.keys(nextDefs).length === 0) continue;
		candidates.push({
			label: `exclude ${excludedKeys.join(", ")}`,
			defs: nextDefs,
		});
	}
	return candidates;
}

function buildBaseCandidates(defs: BuildingDefs): BaseCandidate[] {
	const p = prepareDefs(defs);
	const noReqPositive1x1: string[] = [];
	for (const [key, def] of Object.entries(defs)) {
		if ((def.requirements ?? []).length !== 0) continue;
		const fp = getFootprint(p, key);
		if (fp.w !== 1 || fp.h !== 1) continue;
		if ((p.metaByKey[key]?.netTarget ?? 0) <= 0) continue;
		noReqPositive1x1.push(key);
	}
	noReqPositive1x1.sort((a, b) =>
		compareBuildingMeta(p.metaByKey[b], p.metaByKey[a]),
	);

	if (noReqPositive1x1.length === 0) {
		return [{ label: "", baseBuilding: "", defs }];
	}

	return noReqPositive1x1.map((buildingType, index) => {
		const candidateDefs: BuildingDefs = { ...defs };
		for (const otherType of noReqPositive1x1) {
			if (otherType !== buildingType) delete candidateDefs[otherType];
		}
		return {
			label: index !== 0 ? `base ${buildingType}` : "",
			baseBuilding: buildingType,
			defs: candidateDefs,
		};
	});
}

function joinCandidateLabels(...parts: string[]): string {
	return parts.filter((p) => p !== "").join(" | ");
}

function resultOccupiedTiles(result: Result): number {
	let tiles = 0;
	for (const row of result.grid) {
		for (const cell of row) {
			if (cell !== null && cell.type !== "road") tiles++;
		}
	}
	return tiles;
}

function compareFloat(a: number, b: number): number {
	const epsilon = 1e-9;
	if (Math.abs(a - b) <= epsilon) return 0;
	return a > b ? 1 : -1;
}

function compareResults(a: Result, b: Result): number {
	const cmp = compareFloat(a.score, b.score);
	if (cmp !== 0) return cmp;
	const aTiles = resultOccupiedTiles(a);
	const bTiles = resultOccupiedTiles(b);
	if (aTiles !== bTiles) return aTiles > bTiles ? 1 : -1;
	const aDensity = aTiles > 0 ? a.score / aTiles : 0;
	const bDensity = bTiles > 0 ? b.score / bTiles : 0;
	return compareFloat(aDensity, bDensity);
}

// ---- single run ----

function runSingle(
	width: number,
	height: number,
	normalized: BuildingDefs,
	baseBuilding: string,
): Result {
	const p = prepareDefs(normalized);
	const state = new OptimizerState(width, height, p);
	const logLines: string[] = [];
	const addLog = (msg: string) => logLines.push(msg);

	const types = Object.keys(normalized).sort();
	const types1x1: string[] = [];
	const bigTypes: string[] = [];
	for (const buildingType of types) {
		const fp = getFootprint(p, buildingType);
		if (fp.w === 1 && fp.h === 1) types1x1.push(buildingType);
		else bigTypes.push(buildingType);
	}
	bigTypes.sort((a, b) => compareBuildingMeta(p.metaByKey[b], p.metaByKey[a]));
	const allTypes = [...bigTypes, ...types1x1];

	addLog("Phase 0: Roads");
	state.placeRoads();

	if (baseBuilding !== "") {
		addLog(
			`Phase 1: Fill base -> ${baseBuilding} (${formatScore(p.metaByKey[baseBuilding].netTarget)} net ${p.objective.primaryResource})`,
		);
		for (let r = 0; r < height; r++) {
			for (let c = 0; c < width; c++) {
				if (state.grid[r][c] === null) {
					state.addBuilding(null, baseBuilding, r, c);
				}
			}
		}
	} else {
		addLog("Phase 1: No eligible 1x1 base building found");
	}
	state.stabilizeAll(null);

	addLog(`  Base score: ${formatScore(state.score())}`);
	addLog("Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)");

	let pass = 0;
	let improved = true;
	while (improved && pass < 120) {
		improved = false;
		pass++;

		let currentMetrics = { ...state.metrics };
		for (const key of state.sorted1x1Anchors()) {
			const currentType = state.anchors.get(key);
			if (currentType === undefined) continue;
			let bestType = "";
			let bestMetrics = currentMetrics;
			for (const nextType of types1x1) {
				if (
					nextType === currentType ||
					!state.canReplaceAnchorWith(key, nextType)
				)
					continue;
				const [metrics, ok] = state.trialReplaceOne(key, nextType);
				if (ok && compareMetrics(metrics, bestMetrics) > 0) {
					bestMetrics = metrics;
					bestType = nextType;
				}
			}
			if (bestType !== "" && state.commitReplaceOne(key, bestType)) {
				improved = true;
				currentMetrics = { ...state.metrics };
			}
		}

		currentMetrics = { ...state.metrics };
		for (const buildingType of bigTypes) {
			const fp = getFootprint(p, buildingType);
			for (let r = 0; r <= height - fp.h; r++) {
				for (let c = 0; c <= width - fp.w; c++) {
					const footprintAnchors: number[] = [];
					let canReplace = true;
					outer: for (let dr = 0; dr < fp.h && canReplace; dr++) {
						for (let dc = 0; dc < fp.w && canReplace; dc++) {
							const cell = state.grid[r + dr][c + dc];
							if (cell === null) continue;
							if (cell.type === "road") {
								canReplace = false;
								break outer;
							}
							if (cell.anchor[0] !== r + dr || cell.anchor[1] !== c + dc) {
								canReplace = false;
								break outer;
							}
							const cellFp = getFootprint(p, cell.type);
							if (cellFp.w !== 1 || cellFp.h !== 1) {
								canReplace = false;
								break outer;
							}
							footprintAnchors.push(anchorKey(cell.anchor[0], cell.anchor[1]));
						}
					}
					if (!canReplace) continue;
					if (
						!state.isActive(buildingType, r, c) ||
						!state.meetsRequirements(buildingType, r, c)
					)
						continue;
					const [metrics, ok] = state.trialPromote(
						buildingType,
						r,
						c,
						footprintAnchors,
					);
					if (
						ok &&
						compareMetrics(metrics, currentMetrics) > 0 &&
						state.commitPromote(buildingType, r, c, footprintAnchors)
					) {
						improved = true;
						currentMetrics = { ...state.metrics };
					}
				}
			}
		}

		if (state.fillEmptyPlacements(allTypes) > 0) improved = true;
		if (pass % 3 === 0) addLog(`  Pass ${pass}: ${formatScore(state.score())}`);
	}

	addLog(`  Converged after ${pass} passes -> ${formatScore(state.score())}`);
	addLog("Phase 3: Pairwise swaps");

	let swapCount = 0;
	let swapRound = 0;
	let swapImproved = true;
	while (swapImproved && swapRound < 6) {
		swapImproved = false;
		swapRound++;
		let currentMetrics = { ...state.metrics };
		const keys = state.sorted1x1Anchors();
		for (let i = 0; i < keys.length; i++) {
			const keyA = keys[i];
			const typeA = state.anchors.get(keyA);
			if (typeA === undefined) continue;
			const [r1, c1] = decodeAnchor(keyA);
			const searchRadius = Math.min(p.maxRadius, 8);
			for (let j = i + 1; j < keys.length; j++) {
				const keyB = keys[j];
				const typeB = state.anchors.get(keyB);
				if (typeB === undefined || typeB === typeA) continue;
				const [r2, c2] = decodeAnchor(keyB);
				if (Math.max(Math.abs(r2 - r1), Math.abs(c2 - c1)) > searchRadius) {
					if (r2 > r1 + searchRadius) break;
					continue;
				}
				const [metrics, ok] = state.trialSwap(keyA, keyB);
				if (
					ok &&
					compareMetrics(metrics, currentMetrics) > 0 &&
					state.commitSwap(keyA, keyB)
				) {
					swapImproved = true;
					swapCount++;
					currentMetrics = { ...state.metrics };
				}
			}
		}
	}

	addLog(`  ${swapCount} swaps -> ${formatScore(state.score())}`);
	addLog("Phase 4: Final cleanup");

	let finalReplacements = 0;
	let currentMetrics = { ...state.metrics };
	for (const key of state.sorted1x1Anchors()) {
		const currentType = state.anchors.get(key);
		if (currentType === undefined) continue;
		let bestType = "";
		let bestMetrics = currentMetrics;
		for (const nextType of types1x1) {
			if (
				nextType === currentType ||
				!state.canReplaceAnchorWith(key, nextType)
			)
				continue;
			const [metrics, ok] = state.trialReplaceOne(key, nextType);
			if (ok && compareMetrics(metrics, bestMetrics) > 0) {
				bestType = nextType;
				bestMetrics = metrics;
			}
		}
		if (bestType !== "" && state.commitReplaceOne(key, bestType)) {
			finalReplacements++;
			currentMetrics = { ...state.metrics };
		}
	}

	const refilled = state.fillEmptyPlacements(allTypes);
	const saturated = state.fillPositiveNetPlacements(allTypes);
	state.stabilizeAll(null);
	addLog(
		`  ${finalReplacements} final replacements, ${refilled} refills, ${saturated} saturations -> ${formatScore(state.score())}`,
	);
	addLog("Done");

	const [stats, counts, buildingStates] = buildResultMetadata(
		state.grid,
		p,
		width,
		height,
	);

	return {
		grid: cloneGrid(state.grid),
		log: [...logLines],
		score: state.score(),
		stats,
		counts,
		buildingStates,
	};
}

// ---- public entry point ----

export function run(width: number, height: number, defs: BuildingDefs): Result {
	if (width < 1 || height < 1)
		throw new Error("width and height must be at least 1");
	const normalized = normalizeDefs(defs);
	const candidates = buildStrategyCandidates(normalized);

	let best: Result | null = null;
	let bestLabel = "";

	for (const candidate of candidates) {
		const baseCandidates = buildBaseCandidates(candidate.defs);
		let bestForStrategy: Result | null = null;
		let bestLabelForStrategy = "";

		for (const base of baseCandidates) {
			let result: Result;
			try {
				result = runSingle(width, height, base.defs, base.baseBuilding);
			} catch (err) {
				if (candidate.label === "") throw err;
				break;
			}
			const label = joinCandidateLabels(candidate.label, base.label);
			if (
				bestForStrategy === null ||
				compareResults(result, bestForStrategy) > 0 ||
				(compareResults(result, bestForStrategy) === 0 &&
					label < bestLabelForStrategy)
			) {
				bestForStrategy = result;
				bestLabelForStrategy = label;
			}
		}

		if (bestForStrategy !== null) {
			if (bestLabelForStrategy !== "") {
				bestForStrategy.log = [
					`Strategy: ${bestLabelForStrategy}`,
					...bestForStrategy.log,
				];
			}
			if (
				best === null ||
				compareResults(bestForStrategy, best) > 0 ||
				(compareResults(bestForStrategy, best) === 0 &&
					candidate.label < bestLabel)
			) {
				best = bestForStrategy;
				bestLabel = candidate.label;
			}
		}
	}

	if (best === null) throw new Error("no viable optimization strategy");
	return best;
}
