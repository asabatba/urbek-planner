package optimizer

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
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
		Score int      `json:"score"`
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
	if refilled != 2 {
		t.Fatalf("expected both holes to be refilled, got %d", refilled)
	}
	if grid[0][0] == nil || grid[0][1] == nil {
		t.Fatal("expected empty tiles to be refilled")
	}
}

func TestRunParityFixtures(t *testing.T) {
	defs := loadDefaultDefs(t)
	cases := []struct {
		name  string
		w     int
		h     int
		score int
		log   []string
		hash  string
	}{
		{
			name:  "12x12",
			w:     12,
			h:     12,
			score: 3840,
			log: []string{
				"Phase 0: Roads",
				"Phase 1: Fill base -> red_orchard (32 prod)",
				"  Base score: 3840",
				"Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)",
				"  Converged after 1 passes -> 3840",
				"Phase 3: Pairwise swaps",
				"  0 swaps -> 3840",
				"Phase 4: Final cleanup",
				"  0 final replacements, 0 refills -> 3840",
				"Done",
			},
			hash: "61e3ece731336e80c50046256573582b7a9d91385d92a3e3c5f3a80091ee2f29",
		},
		{
			name:  "16x16",
			w:     16,
			h:     16,
			score: 7168,
			log: []string{
				"Phase 0: Roads",
				"Phase 1: Fill base -> red_orchard (32 prod)",
				"  Base score: 7168",
				"Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)",
				"  Converged after 1 passes -> 7168",
				"Phase 3: Pairwise swaps",
				"  0 swaps -> 7168",
				"Phase 4: Final cleanup",
				"  0 final replacements, 0 refills -> 7168",
				"Done",
			},
			hash: "c42e2d72aa6f0400ff914e849c942cec4acce94a84ebb1de908317cb2dba0c4a",
		},
	}

	for _, tc := range cases {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			result, err := Run(tc.w, tc.h, defs)
			if err != nil {
				t.Fatal(err)
			}
			if result.Score != tc.score {
				t.Fatalf("unexpected score: %d", result.Score)
			}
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
