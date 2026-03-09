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
			score: 5975,
			log: []string{
				"Phase 0: Roads",
				"Phase 1: Fill base -> farm (22 prod)",
				"  Base score: 2640",
				"Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)",
				"  Pass 3: 5975",
				"  Converged after 3 passes -> 5975",
				"Phase 3: Pairwise swaps",
				"  0 swaps -> 5975",
				"Phase 4: Final cleanup",
				"  0 final replacements -> 5975",
				"Done",
			},
			hash: "a31b5d19e76a5e301f0bdd4bebd7c702607c9c9fd7666a3dfe4ffdc7ef4fe5b9",
		},
		{
			name:  "16x16",
			w:     16,
			h:     16,
			score: 11729,
			log: []string{
				"Phase 0: Roads",
				"Phase 1: Fill base -> farm (22 prod)",
				"  Base score: 4928",
				"Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)",
				"  Pass 3: 11729",
				"  Converged after 3 passes -> 11729",
				"Phase 3: Pairwise swaps",
				"  0 swaps -> 11729",
				"Phase 4: Final cleanup",
				"  0 final replacements -> 11729",
				"Done",
			},
			hash: "de4adcf7f1d6c9d4ca2609c7b1a07da5412e1bab4e67f428a66a45586e372143",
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
