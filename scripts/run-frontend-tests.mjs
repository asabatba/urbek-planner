import assert from "node:assert/strict";

const api = await import("../src/optimizer/api.ts");
const engine = await import("../src/optimizer/engine.ts");

async function testCreateOptimizationJob() {
	const calls = [];
	globalThis.fetch = async (url, init) => {
		calls.push({ url: String(url), init });
		return new Response(JSON.stringify({ jobId: "abc", status: "queued" }), {
			status: 202,
			headers: { "Content-Type": "application/json" },
		});
	};

	const result = await api.createOptimizationJob({
		width: 12,
		height: 12,
		defs: { farm: { production: { food: 22 } } },
	});

	assert.deepEqual(result, { jobId: "abc", status: "queued" });
	assert.equal(calls[0]?.url, "/api/optimize/jobs");
	assert.equal(calls[0]?.init?.method, "POST");
}

async function testGetOptimizationJob() {
	globalThis.fetch = async () =>
		new Response(JSON.stringify({ jobId: "abc", status: "running" }), {
			status: 200,
			headers: { "Content-Type": "application/json" },
		});

	const result = await api.getOptimizationJob("abc");
	assert.equal(result.status, "running");
}

async function testWaitForOptimizationResult() {
	let count = 0;
	globalThis.fetch = async () => {
		count++;
		const payload =
			count < 2
				? { jobId: "abc", status: "running" }
				: {
						jobId: "abc",
						status: "completed",
						result: { grid: [], log: [], score: 1 },
					};
		return new Response(JSON.stringify(payload), {
			status: 200,
			headers: { "Content-Type": "application/json" },
		});
	};

	const result = await api.waitForOptimizationResult("abc", { intervalMs: 1 });
	assert.equal(result.status, "completed");
	assert.equal(result.result?.score, 1);
}

function testRunOptimizerUsesNetFoodPerTile() {
	const defs = {
		farm: { production: { food: 20 } },
		processor: {
			footprint: { w: 2, h: 2 },
			production: { food: 200 },
			consumption: { food: 160 },
		},
	};

	const result = engine.runOptimizer(2, 2, defs);
	assert.equal(result.score, 20);
	assert.equal(result.grid[0][0]?.type, "farm");
	assert.equal(result.grid[1][1]?.type, "farm");
}

function testRunOptimizerScoreUsesNetFoodAndOccupiedTiles() {
	const defs = {
		mill: {
			footprint: { w: 2, h: 1 },
			production: { food: 30 },
			consumption: { food: 10 },
		},
	};

	const result = engine.runOptimizer(2, 1, defs);
	assert.equal(result.score, 10);
}

function testRunOptimizerFillsProfitableEmptyTiles() {
	const defs = {
		premium: {
			production: { food: 20 },
			requirements: [
				{ type: "count", target: "premium", radius: 2, operator: "=", value: 0 },
			],
		},
		shed: { production: { food: 1 } },
	};

	const result = engine.runOptimizer(2, 1, defs);
	assert.equal(result.grid[0][0]?.type, "premium");
	assert.equal(result.grid[0][1]?.type, "shed");
}

await testCreateOptimizationJob();
await testGetOptimizationJob();
await testWaitForOptimizationResult();
testRunOptimizerUsesNetFoodPerTile();
testRunOptimizerScoreUsesNetFoodAndOccupiedTiles();
testRunOptimizerFillsProfitableEmptyTiles();
console.log("frontend tests passed");
