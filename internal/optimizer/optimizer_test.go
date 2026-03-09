package optimizer

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"math"
	"testing"
)

//go:embed testdata/default_defs.json
var defaultDefsJSON []byte

func loadDefaultDefs(t *testing.T) BuildingDefs {
	t.Helper()
	var defs BuildingDefs
	if err := json.Unmarshal(defaultDefsJSON, &defs); err != nil {
		t.Fatal(err)
	}
	return defs
}

func resultHash(t *testing.T, result Result) string {
	t.Helper()
	payload, err := json.Marshal(struct {
		Score float64  `json:"score"`
		Log   []string `json:"log"`
		Grid  Grid     `json:"grid"`
	}{
		Score: result.Score,
		Log:   result.Log,
		Grid:  result.Grid,
	})
	if err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(payload)
	return hex.EncodeToString(sum[:])
}

func assertFloatEqual(t *testing.T, got, want float64) {
	t.Helper()
	if math.Abs(got-want) > 1e-9 {
		t.Fatalf("unexpected float: got %.12f want %.12f", got, want)
	}
}

func TestIsActiveCountRequirement(t *testing.T) {
	defs := BuildingDefs{
		"farm": {Production: ResourceMap{"food": 22}},
		"farm_house": {
			Production: ResourceMap{"food": 100},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "farm", Radius: 1, Operator: ">=", Value: 1},
			},
		},
	}

	p := prepare(defs)
	grid := makeGrid(2, 1)
	placeBuilding(grid, p, "farm", 0, 0)
	placeBuilding(grid, p, "farm_house", 0, 1)
	if !IsActive(grid, defs, "farm_house", 0, 1) {
		t.Fatal("expected farm_house to be active")
	}
}

func TestIsActiveIgnoresBuildRequirements(t *testing.T) {
	defs := BuildingDefs{
		"farm_house": {
			Production: ResourceMap{"food": 100},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "farm", Radius: 1, Operator: ">=", Value: 1},
			},
		},
	}

	p := prepare(defs)
	grid := makeGrid(1, 1)
	placeBuilding(grid, p, "farm_house", 0, 0)
	if !IsActive(grid, defs, "farm_house", 0, 0) {
		t.Fatal("expected build requirements to be separate from active checks")
	}
}

func TestIsActiveRoadDistance(t *testing.T) {
	dist := 1
	defs := BuildingDefs{
		"farm": {
			Production:  ResourceMap{"food": 22},
			Constraints: &BuildingConstraints{RoadDistanceMax: &dist},
		},
	}

	p := prepare(defs)
	grid := makeGrid(3, 1)
	grid[0][0] = &GridCell{Type: "road", Anchor: [2]int{0, 0}}
	placeBuilding(grid, p, "farm", 0, 2)
	if IsActive(grid, defs, "farm", 0, 2) {
		t.Fatal("expected farm to be inactive due to road distance")
	}
}

func TestCanPlaceOnEmptyRejectsUnmetRequirements(t *testing.T) {
	defs := BuildingDefs{
		"farm": {Production: ResourceMap{"food": 22}},
		"farm_house": {
			Production: ResourceMap{"food": 100},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "farm", Radius: 1, Operator: ">=", Value: 1},
			},
		},
	}

	p := prepare(defs)
	grid := makeGrid(2, 1)
	if canPlaceOnEmpty(grid, p, "farm_house", 0, 0, 2, 1) {
		t.Fatal("expected placement to reject unmet requirements")
	}

	placeBuilding(grid, p, "farm", 0, 1)
	if !canPlaceOnEmpty(grid, p, "farm_house", 0, 0, 2, 1) {
		t.Fatal("expected placement to allow satisfied requirements")
	}
}

func TestStabilizeGridRemovesInvalidCascades(t *testing.T) {
	zero := 0
	defs := BuildingDefs{
		"farm": {
			Production:  ResourceMap{"food": 22},
			Constraints: &BuildingConstraints{RoadDistanceMax: &zero},
		},
		"farm_house": {
			Production: ResourceMap{"food": 100},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "farm", Radius: 1, Operator: ">=", Value: 1},
			},
		},
	}

	p := prepare(defs)
	grid := makeGrid(2, 1)
	placeBuilding(grid, p, "farm", 0, 0)
	placeBuilding(grid, p, "farm_house", 0, 1)

	if !stabilizeGrid(grid, p) {
		t.Fatal("expected stabilizeGrid to remove invalid buildings")
	}
	if grid[0][0] != nil || grid[0][1] != nil {
		t.Fatal("expected cascading invalid buildings to disappear")
	}
}

func TestFillEmptyPlacementsRefillsHoles(t *testing.T) {
	defs := BuildingDefs{
		"base": {Production: ResourceMap{"food": 5}},
		"boosted": {
			Production: ResourceMap{"food": 20},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "support", Radius: 1, Operator: ">=", Value: 1},
			},
		},
		"support": {Production: ResourceMap{"food": 1}},
	}

	p := prepare(defs)
	grid := makeGrid(2, 1)
	placeBuilding(grid, p, "support", 0, 0)
	placeBuilding(grid, p, "boosted", 0, 1)
	removeBuilding(grid, p, 0, 0)
	stabilizeGrid(grid, p)

	if grid[0][1] != nil {
		t.Fatal("expected unsupported building to disappear before refill")
	}

	refilled := fillEmptyPlacements(grid, p, 2, 1, []string{"boosted", "base", "support"})
	if refilled != 1 {
		t.Fatalf("expected only the profitable hole to be refilled, got %d", refilled)
	}
	filledTiles := 0
	for _, cell := range grid[0] {
		if cell != nil {
			filledTiles++
		}
	}
	if filledTiles != 1 {
		t.Fatal("expected exactly one tile to be refilled")
	}
}

func TestTotalScoreUsesNetFoodPerOccupiedTile(t *testing.T) {
	defs := BuildingDefs{
		"farm": {
			Production:  ResourceMap{"food": 14},
			Consumption: ResourceMap{"food": 2},
		},
		"mill": {
			Footprint:   &Footprint{W: 2, H: 1},
			Production:  ResourceMap{"food": 30},
			Consumption: ResourceMap{"food": 10},
		},
	}

	p := prepare(defs)
	grid := makeGrid(3, 1)
	placeBuilding(grid, p, "farm", 0, 0)
	placeBuilding(grid, p, "mill", 0, 1)

	assertFloatEqual(t, totalScore(grid, p, 3, 1), 32.0/3.0)
}

func TestTotalScoreIgnoresRoadTilesAndInactiveBuildings(t *testing.T) {
	dist := 1
	defs := BuildingDefs{
		"farm": {
			Production:  ResourceMap{"food": 20},
			Constraints: &BuildingConstraints{RoadDistanceMax: &dist},
		},
	}

	p := prepare(defs)
	grid := makeGrid(3, 1)
	grid[0][0] = &GridCell{Type: "road", Anchor: [2]int{0, 0}}
	placeBuilding(grid, p, "farm", 0, 1)
	placeBuilding(grid, p, "farm", 0, 2)

	assertFloatEqual(t, totalScore(grid, p, 3, 1), 20)
}

func TestRunPrefersHigherNetFoodPerTileOverRawProduction(t *testing.T) {
	defs := BuildingDefs{
		"farm": {Production: ResourceMap{"food": 20}},
		"processor": {
			Footprint:   &Footprint{W: 2, H: 2},
			Production:  ResourceMap{"food": 200},
			Consumption: ResourceMap{"food": 160},
		},
	}

	result, err := Run(2, 2, defs)
	if err != nil {
		t.Fatal(err)
	}

	assertFloatEqual(t, result.Score, 20)
	if result.Grid[0][0] == nil || result.Grid[0][0].Type != "farm" {
		t.Fatal("expected farm layout to win on net food/tile")
	}
	if result.Grid[1][1] == nil || result.Grid[1][1].Type != "farm" {
		t.Fatal("expected processor not to replace the full grid")
	}
}

func TestFillPositiveNetPlacementsFillsProfitableHoles(t *testing.T) {
	defs := BuildingDefs{
		"premium": {
			Production: ResourceMap{"food": 20},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "premium", Radius: 2, Operator: "=", Value: 0},
			},
		},
		"shed": {Production: ResourceMap{"food": 1}},
	}

	p := prepare(defs)
	grid := makeGrid(2, 1)
	placeBuilding(grid, p, "premium", 0, 0)
	if placed := fillPositiveNetPlacements(grid, p, 2, 1, []string{"premium", "shed"}); placed != 1 {
		t.Fatalf("expected one profitable filler placement, got %d", placed)
	}
	if grid[0][1] == nil || grid[0][1].Type != "shed" {
		t.Fatal("expected profitable empty tile to be filled")
	}
}

func TestRunIncludesFrontendMetadata(t *testing.T) {
	defs := BuildingDefs{
		"farm": {Production: ResourceMap{"food": 20}},
	}

	result, err := Run(2, 1, defs)
	if err != nil {
		t.Fatal(err)
	}
	if result.Stats.Active != 2 || result.Stats.Inactive != 0 {
		t.Fatalf("unexpected stats: %+v", result.Stats)
	}
	if len(result.Counts) != 1 || result.Counts[0].Type != "farm" || result.Counts[0].Count != 2 {
		t.Fatalf("unexpected counts: %+v", result.Counts)
	}
	if len(result.BuildingStates) != 2 {
		t.Fatalf("unexpected building state count: %d", len(result.BuildingStates))
	}
	if !result.BuildingStates[0].Active || result.BuildingStates[0].Footprint != (Footprint{W: 1, H: 1}) {
		t.Fatalf("unexpected building state: %+v", result.BuildingStates[0])
	}
}

func TestRunNeverReturnsInactiveBuildings(t *testing.T) {
	dist := 0
	defs := BuildingDefs{
		"farm": {
			Production:  ResourceMap{"food": 20},
			Constraints: &BuildingConstraints{RoadDistanceMax: &dist},
		},
		"farm_house": {
			Production: ResourceMap{"food": 40},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "farm", Radius: 1, Operator: ">=", Value: 1},
			},
		},
	}

	result, err := Run(3, 2, defs)
	if err != nil {
		t.Fatal(err)
	}
	if result.Stats.Inactive != 0 {
		t.Fatalf("expected no inactive buildings in final result: %+v", result.Stats)
	}
	for _, state := range result.BuildingStates {
		if !state.Active {
			t.Fatalf("expected final result to contain only active buildings, found %+v", state)
		}
	}
}

func TestRunParityFixtures(t *testing.T) {
	defs := loadDefaultDefs(t)
	cases := []struct {
		name  string
		w     int
		h     int
		score float64
		log   []string
		hash  string
	}{
		{
			name:  "12x12",
			w:     12,
			h:     12,
			score: 32,
			log: []string{
				"Phase 0: Roads",
				"Phase 1: Fill base -> red_orchard (32.00 net food/tile)",
				"  Base score: 32.00",
				"Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)",
				"  Converged after 1 passes -> 32.00",
				"Phase 3: Pairwise swaps",
				"  0 swaps -> 32.00",
				"Phase 4: Final cleanup",
				"  0 final replacements, 0 refills, 0 saturations -> 32.00",
				"Done",
			},
			hash: "72a71789ed747076c4a25d4de75fabc2d3e8f3102e7560a13f34f231bc015d79",
		},
		{
			name:  "16x16",
			w:     16,
			h:     16,
			score: 32,
			log: []string{
				"Phase 0: Roads",
				"Phase 1: Fill base -> red_orchard (32.00 net food/tile)",
				"  Base score: 32.00",
				"Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)",
				"  Converged after 1 passes -> 32.00",
				"Phase 3: Pairwise swaps",
				"  0 swaps -> 32.00",
				"Phase 4: Final cleanup",
				"  0 final replacements, 0 refills, 0 saturations -> 32.00",
				"Done",
			},
			hash: "a6cc2386936834fd982641493a6cb0515533601ca8414c4a94bfa16c5fc5918a",
		},
	}

	for _, tc := range cases {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			result, err := Run(tc.w, tc.h, defs)
			if err != nil {
				t.Fatal(err)
			}
			assertFloatEqual(t, result.Score, tc.score)
			if len(result.Log) != len(tc.log) {
				t.Fatalf("unexpected log length: %d", len(result.Log))
			}
			for index, line := range tc.log {
				if result.Log[index] != line {
					t.Fatalf("unexpected log line %d: %q", index, result.Log[index])
				}
			}
			if got := resultHash(t, result); got != tc.hash {
				t.Fatalf("unexpected parity hash: %s", got)
			}
		})
	}
}
