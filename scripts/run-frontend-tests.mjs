import assert from "node:assert/strict";

const api = await import("../src/optimizer/api.ts");
const config = await import("../src/optimizer/config.ts");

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

function testNormalizeDefsInput() {
	const result = config.normalizeDefsInput({
		buildings: {
			farm: {
				production: { food: 12 },
				constraints: {
					road_distance_max: 4,
					buildable_in: ["grass"],
				},
			},
		},
	});

	assert.deepEqual(result, {
		farm: {
			production: { food: 12 },
			constraints: { road_distance_max: 4 },
		},
	});
}

function testResolveBuildingAppearance() {
	const defs = {
		farm: {
			appearance: { color: "#123456", mark: "🌾" },
		},
		barn: {},
	};

	const explicit = config.resolveBuildingAppearance(defs, "farm");
	const fallbackA = config.resolveBuildingAppearance(defs, "barn");
	const fallbackB = config.resolveBuildingAppearance(defs, "barn");

	assert.deepEqual(explicit, { color: "#123456", mark: "🌾" });
	assert.equal(fallbackA.color, fallbackB.color);
	assert.equal(fallbackA.mark, fallbackB.mark);
	assert.ok(fallbackA.color.startsWith("hsl("));
	assert.ok(fallbackA.mark.length >= 1);
}

function testCreateUniqueBuildingKey() {
	const key = config.createUniqueBuildingKey({
		new_building: {},
		new_building_2: {},
	});
	assert.equal(key, "new_building_3");
}

await testCreateOptimizationJob();
await testGetOptimizationJob();
await testWaitForOptimizationResult();
testNormalizeDefsInput();
testResolveBuildingAppearance();
testCreateUniqueBuildingKey();
console.log("frontend tests passed");
