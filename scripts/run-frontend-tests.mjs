import assert from "node:assert/strict";

const api = await import("../src/optimizer/api.ts");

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
						result: {
							grid: [],
							log: [],
							score: 1,
							stats: {
								production: { food: 10 },
								consumption: {},
								storage: {},
								residents: 0,
								happiness: 0,
								active: 1,
								inactive: 0,
								tiles: 1,
								roadTiles: 0,
							},
							counts: [{ type: "farm", count: 1, active: 1 }],
							buildingStates: [
								{
									type: "farm",
									anchor: [0, 0],
									footprint: { w: 1, h: 1 },
									active: true,
								},
							],
						},
					};
		return new Response(JSON.stringify(payload), {
			status: 200,
			headers: { "Content-Type": "application/json" },
		});
	};

	const result = await api.waitForOptimizationResult("abc", { intervalMs: 1 });
	assert.equal(result.status, "completed");
	assert.equal(result.result?.score, 1);
	assert.equal(result.result?.stats.active, 1);
	assert.equal(result.result?.counts[0]?.type, "farm");
	assert.equal(result.result?.buildingStates[0]?.footprint.w, 1);
}

await testCreateOptimizationJob();
await testGetOptimizationJob();
await testWaitForOptimizationResult();
console.log("frontend tests passed");
