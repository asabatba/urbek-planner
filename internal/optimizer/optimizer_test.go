package optimizer

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"math"
	"strconv"
	"strings"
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

func frontendLikeDefs() BuildingDefs {
	road5 := 5
	road3 := 3
	return BuildingDefs{
		"farm": {
			Production:  ResourceMap{"food": 14},
			Consumption: ResourceMap{"work": 5},
			Constraints: &BuildingConstraints{RoadDistanceMax: &road5},
		},
		"farm_house": {
			Production:  ResourceMap{"food": 100},
			Storage:     ResourceMap{"food": 200},
			Constraints: &BuildingConstraints{RoadDistanceMax: &road3},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "farm_house", Radius: 5, Operator: "=", Value: 0},
				{Type: "count", Target: "farm", Radius: 3, Operator: ">=", Value: 12},
			},
		},
		"tenant_farmer": {
			Production: ResourceMap{"food": 75},
			Storage:    ResourceMap{"food": 50},
			Residents:  10,
			Happiness:  1,
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "tenant_farmer", Radius: 1, Operator: "<=", Value: 5},
				{Type: "count", Target: "farm", Radius: 1, Operator: ">=", Value: 3},
			},
		},
		"landlord_house": {
			Footprint:   &Footprint{W: 2, H: 2},
			Production:  ResourceMap{"food": 300},
			Storage:     ResourceMap{"food": 200},
			Consumption: ResourceMap{"work": 100},
			Residents:   10,
			Happiness:   11,
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "landlord_house", Radius: 8, Operator: "=", Value: 0},
				{Type: "count", Target: "tenant_farmer", Radius: 5, Operator: ">=", Value: 4},
			},
		},
		"orchard": {
			Production:  ResourceMap{"food": 32},
			Consumption: ResourceMap{"work": 5, "skilled_work": 7},
			Constraints: &BuildingConstraints{RoadDistanceMax: &road5},
			Requirements: []BuildingRequirement{
				{Type: "environment", Target: "pollution", Radius: 6, Operator: "=", Value: 0},
				{Type: "count", Target: "farm_house", Radius: 6, Operator: ">=", Value: 1},
			},
		},
		"grain_silo": {
			Footprint:   &Footprint{W: 2, H: 2},
			Production:  ResourceMap{"food": 200},
			Storage:     ResourceMap{"food": 200},
			Constraints: &BuildingConstraints{RoadDistanceMax: &road3},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "grain_silo", Radius: 6, Operator: "=", Value: 0},
				{Type: "count", Target: "modern_grain_silo", Radius: 6, Operator: "=", Value: 0},
				{Type: "count", Target: "farm_house", Radius: 6, Operator: ">=", Value: 2},
			},
		},
		"fruit_processor": {
			Footprint:   &Footprint{W: 2, H: 2},
			Production:  ResourceMap{"food": 1800},
			Consumption: ResourceMap{"work": 100, "skilled_work": 100, "high_skilled_work": 200, "energy": 100, "science": 1},
			Constraints: &BuildingConstraints{RoadDistanceMax: &road3},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "orchard", Radius: 6, Operator: ">=", Value: 50},
				{Type: "count", Target: "fruit_processor", Radius: 6, Operator: "=", Value: 0},
			},
		},
	}
}

func cloneDefs(defs BuildingDefs) BuildingDefs {
	next := make(BuildingDefs, len(defs))
	for key, def := range defs {
		next[key] = def
	}
	return next
}

func resultCount(result Result, buildingType string) int {
	for _, count := range result.Counts {
		if count.Type == buildingType {
			return count.Count
		}
	}
	return 0
}

func parseLoggedScore(t *testing.T, line string) float64 {
	t.Helper()
	idx := strings.LastIndex(line, "-> ")
	if idx == -1 {
		t.Fatalf("expected score in log line: %q", line)
	}
	score, err := strconv.ParseFloat(strings.TrimSpace(line[idx+3:]), 64)
	if err != nil {
		t.Fatalf("parse score %q: %v", line, err)
	}
	return score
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

func TestFillEmptyPlacementsFillsAllProfitableHoles(t *testing.T) {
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
		t.Fatalf("expected both profitable holes to be refilled, got %d", refilled)
	}
	filledTiles := 0
	for _, cell := range grid[0] {
		if cell != nil {
			filledTiles++
		}
	}
	if filledTiles != 2 {
		t.Fatal("expected both tiles to be refilled")
	}
}

func TestTotalScoreUsesTotalNetFood(t *testing.T) {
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

	assertFloatEqual(t, totalScore(grid, p, 3, 1), 32)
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

func TestRunPrefersHigherTotalNetFoodOverSparseEfficiency(t *testing.T) {
	defs := BuildingDefs{
		"premium": {
			Production: ResourceMap{"food": 25},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "premium", Radius: 1, Operator: "=", Value: 0},
			},
		},
		"shed": {Production: ResourceMap{"food": 20}},
	}

	result, err := Run(2, 1, defs)
	if err != nil {
		t.Fatal(err)
	}

	assertFloatEqual(t, result.Score, 45)
	if result.Grid[0][0] == nil || result.Grid[0][0].Type != "premium" {
		t.Fatal("expected premium building to remain in the best total-food layout")
	}
	if result.Grid[0][1] == nil || result.Grid[0][1].Type != "shed" {
		t.Fatal("expected optimizer to fill the remaining profitable tile")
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

func TestCommitReplaceOneRevalidatesDependentAnchorsInRadius(t *testing.T) {
	defs := BuildingDefs{
		"support": {Production: ResourceMap{"food": 5}},
		"upgrade": {Production: ResourceMap{"food": 6}},
		"premium": {
			Production: ResourceMap{"food": 100},
			Requirements: []BuildingRequirement{
				{Type: "count", Target: "support", Radius: 2, Operator: ">=", Value: 2},
			},
		},
	}

	p := prepare(defs)
	grid := makeGrid(3, 1)
	placeBuilding(grid, p, "support", 0, 0)
	placeBuilding(grid, p, "support", 0, 1)
	placeBuilding(grid, p, "premium", 0, 2)

	state := buildStateFromGrid(grid, p)
	if !state.isValidAnchor(anchorKey(0, 2)) {
		t.Fatal("expected premium building to start valid")
	}
	if !state.commitReplaceOne(anchorKey(0, 0), "upgrade") {
		t.Fatal("expected replacement to commit")
	}
	if _, ok := state.anchors[anchorKey(0, 2)]; ok {
		t.Fatal("expected dependent premium building to be removed immediately")
	}
	if state.grid[0][2] != nil {
		t.Fatal("expected premium tile to be empty after incremental stabilization")
	}
}

func TestRunFrontend15x15DoesNotCollapseToSparseInvalidLayout(t *testing.T) {
	defs := frontendLikeDefs()

	result, err := Run(15, 15, defs)
	if err != nil {
		t.Fatal(err)
	}
	if result.Stats.Active <= 30 {
		t.Fatalf("expected dense valid layout, got only %d active buildings", result.Stats.Active)
	}

	var convergedScore float64
	var finalScore float64
	for _, line := range result.Log {
		if strings.Contains(line, "Converged after") {
			convergedScore = parseLoggedScore(t, line)
		}
		if strings.Contains(line, "final replacements") {
			finalScore = parseLoggedScore(t, line)
		}
	}
	if finalScore == 0 {
		t.Fatalf("expected final cleanup score in log: %+v", result.Log)
	}
	if finalScore+1e-9 < convergedScore {
		t.Fatalf("expected final cleanup to preserve or improve score, converged=%.2f final=%.2f", convergedScore, finalScore)
	}
}

func TestRunEnabledOptionalBranchDoesNotLowerBestScore(t *testing.T) {
	withTenants := frontendLikeDefs()
	withoutTenants := cloneDefs(withTenants)
	delete(withoutTenants, "tenant_farmer")
	delete(withoutTenants, "landlord_house")

	withResult, err := Run(15, 15, withTenants)
	if err != nil {
		t.Fatal(err)
	}
	withoutResult, err := Run(15, 15, withoutTenants)
	if err != nil {
		t.Fatal(err)
	}

	if withResult.Score < withoutResult.Score {
		t.Fatalf("expected enabled tenant branch to preserve the best score, with=%.0f without=%.0f", withResult.Score, withoutResult.Score)
	}
	if len(withResult.Log) == 0 || !strings.HasPrefix(withResult.Log[0], "Strategy: ") {
		t.Fatalf("expected winning alternative strategy to be surfaced in logs: %+v", withResult.Log)
	}
}

func TestRunHighFoodNoRequirementBaseDoesNotTrapSearch(t *testing.T) {
	withBonus := frontendLikeDefs()
	withBonus["bonus_food"] = BuildingDef{
		Production:  ResourceMap{"food": 24},
		Consumption: ResourceMap{},
		Storage:     ResourceMap{},
		Requirements: []BuildingRequirement{},
	}
	withoutBonus := cloneDefs(withBonus)
	delete(withoutBonus, "bonus_food")

	withResult, err := Run(15, 15, withBonus)
	if err != nil {
		t.Fatal(err)
	}
	withoutResult, err := Run(15, 15, withoutBonus)
	if err != nil {
		t.Fatal(err)
	}

	if withResult.Score < withoutResult.Score {
		t.Fatalf("expected bonus base candidate to preserve best score, with=%.0f without=%.0f", withResult.Score, withoutResult.Score)
	}
	if resultCount(withResult, "bonus_food") >= resultCount(withResult, "farm") {
		t.Fatalf("expected farm-based layout to beat bonus monoculture, counts=%+v", withResult.Counts)
	}
	if len(withResult.Log) == 0 || withResult.Log[0] != "Strategy: exclude landlord_house, tenant_farmer | base farm" {
		t.Fatalf("expected winning base seed to be surfaced in logs: %+v", withResult.Log)
	}
}

func TestRunFrontendBaselineScores(t *testing.T) {
	defs := frontendLikeDefs()
	cases := []struct {
		name  string
		w     int
		h     int
		score float64
	}{
		{name: "12x12", w: 12, h: 12, score: 8708},
		{name: "15x15", w: 15, h: 15, score: 12736},
		{name: "16x16", w: 16, h: 16, score: 13786},
	}

	for _, tc := range cases {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			result, err := Run(tc.w, tc.h, defs)
			if err != nil {
				t.Fatal(err)
			}
			if result.Score < tc.score {
				t.Fatalf("expected score floor %.0f, got %.0f", tc.score, result.Score)
			}
		})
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
			score: 8708,
			log: []string{
				"Strategy: exclude landlord_house, tenant_farmer | base farm",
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
			},
			hash: "f0a36f2c82ccb4caa3af25a8997c5941008eb25859197946fefa4ca849f66f56",
		},
		{
			name:  "16x16",
			w:     16,
			h:     16,
			score: 13786,
			log: []string{
				"Strategy: exclude landlord_house, tenant_farmer | base farm",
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
			},
			hash: "9210b910360865d387ea06c98f41d719f04b2b7f367465e56ce1251f56466f0f",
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

func BenchmarkRunFrontendDefaults15x15(b *testing.B) {
	defs := frontendLikeDefs()
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		result, err := Run(15, 15, defs)
		if err != nil {
			b.Fatal(err)
		}
		if result.Score < 12736 {
			b.Fatalf("unexpected score regression: %.0f", result.Score)
		}
	}
}

func BenchmarkRunFrontendDefaults16x16(b *testing.B) {
	defs := frontendLikeDefs()
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		result, err := Run(16, 16, defs)
		if err != nil {
			b.Fatal(err)
		}
		if result.Score < 13786 {
			b.Fatalf("unexpected score regression: %.0f", result.Score)
		}
	}
}
