import assert from "node:assert/strict";
import crypto from "node:crypto";

const config = await import("../src/optimizer/config.ts");
const optimizer = await import("../src/optimizer/worker/optimizer.ts");
const defsModule = await import("../src/optimizer/defs.ts");

function resultHash(result) {
	const payload = JSON.stringify({
		score: result.score,
		log: result.log,
		grid: result.grid,
	});
	return crypto.createHash("sha256").update(payload).digest("hex");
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

function testFrontendOptimizerParityFixtures() {
	const defs = defsModule.default;
	const cases = [
		{
			name: "12x12",
			w: 12,
			h: 12,
			score: 8708,
			hash: "2523cd08085e80bc94ea7517dc6b30e00a5600075df7454c83568bcab3e8aeea",
			log: [
				"Strategy: exclude landlord_house, tenant_farmer",
				"Phase 0: Roads",
				"Phase 1: Fill base -> farm (14.00 net food)",
				"  Base score: 1680.00",
				"Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)",
				"  Pass 3: 8708.00",
				"  Converged after 4 passes -> 8708.00",
				"Phase 3: Pairwise swaps",
				"  0 swaps -> 8708.00",
				"Phase 4: Final cleanup",
				"  0 final replacements, 0 refills, 0 saturations -> 8708.00",
				"Done",
			],
		},
		{
			name: "16x16",
			w: 16,
			h: 16,
			score: 13786,
			hash: "1699a4c8a14178d6912d1261e2ffd60cfd9bc34ddbb48f220e11b1e5940db568",
			log: [
				"Strategy: exclude landlord_house, tenant_farmer",
				"Phase 0: Roads",
				"Phase 1: Fill base -> farm (14.00 net food)",
				"  Base score: 3136.00",
				"Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)",
				"  Pass 3: 13786.00",
				"  Converged after 3 passes -> 13786.00",
				"Phase 3: Pairwise swaps",
				"  0 swaps -> 13786.00",
				"Phase 4: Final cleanup",
				"  0 final replacements, 0 refills, 0 saturations -> 13786.00",
				"Done",
			],
		},
	];

	for (const testCase of cases) {
		const result = optimizer.run(testCase.w, testCase.h, defs);
		assert.equal(result.score, testCase.score, `${testCase.name} score`);
		assert.deepEqual(result.log, testCase.log, `${testCase.name} log`);
		assert.equal(resultHash(result), testCase.hash, `${testCase.name} hash`);
		assert.equal(result.stats.inactive, 0, `${testCase.name} inactive buildings`);
	}
}

function testFrontendOptimizerBaseline() {
	const defs = defsModule.default;
	const result = optimizer.run(15, 15, defs);
	assert.equal(result.score, 12736);
	assert.equal(
		result.log[0],
		"Strategy: exclude landlord_house, tenant_farmer",
	);
	assert.ok(result.stats.active > 30);
}

testNormalizeDefsInput();
testResolveBuildingAppearance();
testCreateUniqueBuildingKey();
testFrontendOptimizerParityFixtures();
testFrontendOptimizerBaseline();
console.log("frontend tests passed");
