package optimizer

import (
	"fmt"
	"sort"
)

type ResourceMap map[string]int

type Footprint struct {
	W int `json:"w"`
	H int `json:"h"`
}

type BuildingRequirement struct {
	Type     string `json:"type"`
	Target   string `json:"target"`
	Radius   int    `json:"radius"`
	Operator string `json:"operator"`
	Value    int    `json:"value"`
}

type BuildingConstraints struct {
	RoadDistanceMax *int `json:"road_distance_max,omitempty"`
}

type BuildingDef struct {
	Footprint    *Footprint            `json:"footprint,omitempty"`
	Production   ResourceMap           `json:"production,omitempty"`
	Consumption  ResourceMap           `json:"consumption,omitempty"`
	Storage      ResourceMap           `json:"storage,omitempty"`
	Constraints  *BuildingConstraints  `json:"constraints,omitempty"`
	Requirements []BuildingRequirement `json:"requirements,omitempty"`
	Residents    int                   `json:"residents,omitempty"`
	Happiness    int                   `json:"happiness,omitempty"`
}

type BuildingDefs map[string]BuildingDef

type GridCell struct {
	Type   string `json:"type"`
	Anchor [2]int `json:"anchor"`
}

type Grid [][]*GridCell

type Result struct {
	Grid  Grid     `json:"grid"`
	Log   []string `json:"log"`
	Score float64  `json:"score"`
}

type objectiveConfig struct {
	PrimaryResource string
}

type objectiveMetrics struct {
	net   int
	tiles int
}

func (m objectiveMetrics) Score() float64 {
	if m.tiles == 0 {
		return 0
	}
	return float64(m.net) / float64(m.tiles)
}

type meta struct {
	fp        Footprint
	netTarget int
	objective float64
}

type prepared struct {
	defs      BuildingDefs
	metaByKey map[string]meta
	maxRadius int
	objective objectiveConfig
}

const scoreEpsilon = 1e-9

func defaultObjective() objectiveConfig {
	return objectiveConfig{PrimaryResource: "food"}
}

func formatScore(score float64) string {
	return fmt.Sprintf("%.2f", score)
}

func normalizeDefs(raw BuildingDefs) (BuildingDefs, error) {
	if len(raw) == 0 {
		return nil, fmt.Errorf("defs must not be empty")
	}

	out := make(BuildingDefs, len(raw))
	for key, def := range raw {
		if def.Footprint != nil && (def.Footprint.W <= 0 || def.Footprint.H <= 0) {
			return nil, fmt.Errorf("invalid footprint for %s", key)
		}
		for _, req := range def.Requirements {
			if req.Type == "" || req.Target == "" {
				return nil, fmt.Errorf("invalid requirement for %s", key)
			}
			if req.Radius < 0 {
				return nil, fmt.Errorf("invalid radius for %s", key)
			}
		}
		out[key] = def
	}
	return out, nil
}

func prepare(defs BuildingDefs) prepared {
	objective := defaultObjective()
	metaByKey := make(map[string]meta, len(defs))
	maxRadius := 1
	for key, def := range defs {
		fp := Footprint{W: 1, H: 1}
		if def.Footprint != nil {
			fp = *def.Footprint
		}
		netTarget := def.Production[objective.PrimaryResource] - def.Consumption[objective.PrimaryResource]
		objectiveValue := float64(netTarget) / float64(fp.W*fp.H)
		metaByKey[key] = meta{fp: fp, netTarget: netTarget, objective: objectiveValue}
		for _, req := range def.Requirements {
			if req.Radius > maxRadius {
				maxRadius = req.Radius
			}
		}
		if def.Constraints != nil && def.Constraints.RoadDistanceMax != nil && *def.Constraints.RoadDistanceMax > maxRadius {
			maxRadius = *def.Constraints.RoadDistanceMax
		}
	}
	return prepared{defs: defs, metaByKey: metaByKey, maxRadius: maxRadius, objective: objective}
}

func getFootprint(p prepared, buildingType string) Footprint {
	if meta, ok := p.metaByKey[buildingType]; ok {
		return meta.fp
	}
	return Footprint{W: 1, H: 1}
}

func makeGrid(width, height int) Grid {
	grid := make(Grid, height)
	for r := 0; r < height; r++ {
		grid[r] = make([]*GridCell, width)
	}
	return grid
}

func placeBuilding(grid Grid, p prepared, buildingType string, r, c int) {
	fp := getFootprint(p, buildingType)
	anchor := [2]int{r, c}
	for dr := 0; dr < fp.H; dr++ {
		for dc := 0; dc < fp.W; dc++ {
			grid[r+dr][c+dc] = &GridCell{Type: buildingType, Anchor: anchor}
		}
	}
}

func removeBuilding(grid Grid, p prepared, r, c int) {
	cell := grid[r][c]
	if cell == nil || cell.Type == "road" {
		return
	}
	fp := getFootprint(p, cell.Type)
	for dr := 0; dr < fp.H; dr++ {
		for dc := 0; dc < fp.W; dc++ {
			grid[r+dr][c+dc] = nil
		}
	}
}

func countInRadius(grid Grid, targetType string, r, c, bw, bh, radius int, selfAnchor *[2]int) int {
	height := len(grid)
	width := len(grid[0])
	seen := make(map[int]struct{})
	count := 0
	for nr := maxInt(0, r-radius); nr <= minInt(height-1, r+bh-1+radius); nr++ {
		for nc := maxInt(0, c-radius); nc <= minInt(width-1, c+bw-1+radius); nc++ {
			cell := grid[nr][nc]
			if cell == nil || cell.Type != targetType {
				continue
			}
			key := cell.Anchor[0]*10000 + cell.Anchor[1]
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			if selfAnchor != nil && cell.Anchor == *selfAnchor {
				continue
			}
			minDistance := int(^uint(0) >> 1)
			for br := r; br < r+bh; br++ {
				for bc := c; bc < c+bw; bc++ {
					d := maxInt(absInt(nr-br), absInt(nc-bc))
					if d < minDistance {
						minDistance = d
					}
				}
			}
			if minDistance <= radius {
				count++
			}
		}
	}
	return count
}

func nearestRoadDist(grid Grid, r, c, bw, bh int) int {
	best := int(^uint(0) >> 1)
	for nr := 0; nr < len(grid); nr++ {
		for nc := 0; nc < len(grid[0]); nc++ {
			cell := grid[nr][nc]
			if cell == nil || cell.Type != "road" {
				continue
			}
			for br := r; br < r+bh; br++ {
				for bc := c; bc < c+bw; bc++ {
					d := maxInt(absInt(nr-br), absInt(nc-bc))
					if d < best {
						best = d
					}
				}
			}
			if best <= 1 {
				return best
			}
		}
	}
	return best
}

func checkOp(actual int, op string, expected int) bool {
	switch op {
	case "=", "==":
		return actual == expected
	case ">=":
		return actual >= expected
	case "<=":
		return actual <= expected
	case ">":
		return actual > expected
	case "<":
		return actual < expected
	default:
		return false
	}
}

func meetsRequirementsPrepared(grid Grid, p prepared, buildingType string, r, c int) bool {
	def, ok := p.defs[buildingType]
	if !ok {
		return false
	}
	fp := getFootprint(p, buildingType)
	for _, req := range def.Requirements {
		switch req.Type {
		case "count":
			selfAnchor := [2]int{r, c}
			count := countInRadius(grid, req.Target, r, c, fp.W, fp.H, req.Radius, &selfAnchor)
			if !checkOp(count, req.Operator, req.Value) {
				return false
			}
		case "environment":
			continue
		default:
			return false
		}
	}
	return true
}

func IsActive(grid Grid, defs BuildingDefs, buildingType string, r, c int) bool {
	p := prepare(defs)
	return isActivePrepared(grid, p, buildingType, r, c)
}

func isActivePrepared(grid Grid, p prepared, buildingType string, r, c int) bool {
	def, ok := p.defs[buildingType]
	if !ok {
		return false
	}
	fp := getFootprint(p, buildingType)
	if def.Constraints != nil && def.Constraints.RoadDistanceMax != nil {
		if nearestRoadDist(grid, r, c, fp.W, fp.H) > *def.Constraints.RoadDistanceMax {
			return false
		}
	}
	return true
}

func objectiveMetricsInWindow(grid Grid, p prepared, r, c, radius int) objectiveMetrics {
	seen := make(map[int]struct{})
	metrics := objectiveMetrics{}
	for nr := maxInt(0, r-radius); nr <= minInt(len(grid)-1, r+radius); nr++ {
		for nc := maxInt(0, c-radius); nc <= minInt(len(grid[0])-1, c+radius); nc++ {
			cell := grid[nr][nc]
			if cell == nil || cell.Type == "road" {
				continue
			}
			key := cell.Anchor[0]*10000 + cell.Anchor[1]
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			if isActivePrepared(grid, p, cell.Type, cell.Anchor[0], cell.Anchor[1]) {
				meta := p.metaByKey[cell.Type]
				metrics.net += meta.netTarget
				metrics.tiles += meta.fp.W * meta.fp.H
			}
		}
	}
	return metrics
}

func stabilizeGrid(grid Grid, p prepared) bool {
	changed := false
	for {
		toRemove := make([][2]int, 0)
		seen := make(map[int]struct{})
		for r := 0; r < len(grid); r++ {
			for c := 0; c < len(grid[0]); c++ {
				cell := grid[r][c]
				if cell == nil || cell.Type == "road" {
					continue
				}
				key := cell.Anchor[0]*10000 + cell.Anchor[1]
				if _, ok := seen[key]; ok {
					continue
				}
				seen[key] = struct{}{}
				if !meetsRequirementsPrepared(grid, p, cell.Type, cell.Anchor[0], cell.Anchor[1]) ||
					!isActivePrepared(grid, p, cell.Type, cell.Anchor[0], cell.Anchor[1]) {
					toRemove = append(toRemove, cell.Anchor)
				}
			}
		}
		if len(toRemove) == 0 {
			return changed
		}
		changed = true
		for _, anchor := range toRemove {
			removeBuilding(grid, p, anchor[0], anchor[1])
		}
	}
}

func stabilizedNeighborhoodScore(grid Grid, p prepared, r, c, radius int) float64 {
	sim := cloneGrid(grid)
	stabilizeGrid(sim, p)
	return objectiveMetricsInWindow(sim, p, r, c, radius).Score()
}

func canPlaceOnEmpty(grid Grid, p prepared, buildingType string, r, c, width, height int) bool {
	fp := getFootprint(p, buildingType)
	if r+fp.H > height || c+fp.W > width {
		return false
	}
	for dr := 0; dr < fp.H; dr++ {
		for dc := 0; dc < fp.W; dc++ {
			if grid[r+dr][c+dc] != nil {
				return false
			}
		}
	}
	placeBuilding(grid, p, buildingType, r, c)
	defer removeBuilding(grid, p, r, c)
	if !meetsRequirementsPrepared(grid, p, buildingType, r, c) {
		return false
	}
	return true
}

func fillEmptyPlacements(grid Grid, p prepared, width, height int, buildingTypes []string) int {
	placements := 0
	improved := true
	for improved {
		improved = false
		for r := 0; r < height; r++ {
			for c := 0; c < width; c++ {
				if grid[r][c] != nil {
					continue
				}
				bestType := ""
				bestDelta := 0.0
				for _, buildingType := range buildingTypes {
					if !canPlaceOnEmpty(grid, p, buildingType, r, c, width, height) {
						continue
					}
					fp := getFootprint(p, buildingType)
					evalR := p.maxRadius + maxInt(fp.W, fp.H)
					before := stabilizedNeighborhoodScore(grid, p, r, c, evalR)
					placeBuilding(grid, p, buildingType, r, c)
					after := stabilizedNeighborhoodScore(grid, p, r, c, evalR)
					removeBuilding(grid, p, r, c)
					delta := after - before
					if delta > bestDelta+scoreEpsilon {
						bestDelta = delta
						bestType = buildingType
					}
				}
				if bestType == "" {
					continue
				}
				placeBuilding(grid, p, bestType, r, c)
				stabilizeGrid(grid, p)
				placements++
				improved = true
			}
		}
	}
	return placements
}

func totalMetrics(grid Grid, p prepared, width, height int) objectiveMetrics {
	seen := make(map[int]struct{})
	metrics := objectiveMetrics{}
	for r := 0; r < height; r++ {
		for c := 0; c < width; c++ {
			cell := grid[r][c]
			if cell == nil || cell.Type == "road" {
				continue
			}
			key := cell.Anchor[0]*10000 + cell.Anchor[1]
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			if isActivePrepared(grid, p, cell.Type, cell.Anchor[0], cell.Anchor[1]) {
				meta := p.metaByKey[cell.Type]
				metrics.net += meta.netTarget
				metrics.tiles += meta.fp.W * meta.fp.H
			}
		}
	}
	return metrics
}

func stabilizedTotalMetrics(grid Grid, p prepared, width, height int) objectiveMetrics {
	sim := cloneGrid(grid)
	stabilizeGrid(sim, p)
	return totalMetrics(sim, p, width, height)
}

func fillPositiveNetPlacements(grid Grid, p prepared, width, height int, buildingTypes []string) int {
	placements := 0
	improved := true
	for improved {
		improved = false
		beforeMetrics := stabilizedTotalMetrics(grid, p, width, height)
		for r := 0; r < height; r++ {
			for c := 0; c < width; c++ {
				if grid[r][c] != nil {
					continue
				}
				bestType := ""
				bestNetDelta := 0
				bestScoreDelta := -1.0
				for _, buildingType := range buildingTypes {
					if p.metaByKey[buildingType].netTarget <= 0 || !canPlaceOnEmpty(grid, p, buildingType, r, c, width, height) {
						continue
					}
					placeBuilding(grid, p, buildingType, r, c)
					afterMetrics := stabilizedTotalMetrics(grid, p, width, height)
					removeBuilding(grid, p, r, c)
					netDelta := afterMetrics.net - beforeMetrics.net
					scoreDelta := afterMetrics.Score() - beforeMetrics.Score()
					if netDelta > bestNetDelta || (netDelta == bestNetDelta && scoreDelta > bestScoreDelta+scoreEpsilon) {
						bestNetDelta = netDelta
						bestScoreDelta = scoreDelta
						bestType = buildingType
					}
				}
				if bestType == "" || bestNetDelta <= 0 {
					continue
				}
				placeBuilding(grid, p, bestType, r, c)
				stabilizeGrid(grid, p)
				beforeMetrics = stabilizedTotalMetrics(grid, p, width, height)
				placements++
				improved = true
			}
		}
	}
	return placements
}

func placeRoads(grid Grid, p prepared) {
	minDist := int(^uint(0) >> 1)
	for _, def := range p.defs {
		if def.Constraints != nil && def.Constraints.RoadDistanceMax != nil && *def.Constraints.RoadDistanceMax < minDist {
			minDist = *def.Constraints.RoadDistanceMax
		}
	}
	if minDist == int(^uint(0)>>1) {
		return
	}
	spacing := 2*minDist + 1
	for r := minDist; r < len(grid); r += spacing {
		for c := 0; c < len(grid[0]); c++ {
			grid[r][c] = &GridCell{Type: "road", Anchor: [2]int{r, c}}
		}
	}
}

func totalScore(grid Grid, p prepared, width, height int) float64 {
	return stabilizedTotalMetrics(grid, p, width, height).Score()
}

func Run(width, height int, defs BuildingDefs) (Result, error) {
	if width < 1 || height < 1 {
		return Result{}, fmt.Errorf("width and height must be at least 1")
	}
	normalized, err := normalizeDefs(defs)
	if err != nil {
		return Result{}, err
	}
	p := prepare(normalized)
	grid := makeGrid(width, height)
	logLines := []string{}
	addLog := func(msg string) {
		logLines = append(logLines, msg)
	}

	types := make([]string, 0, len(normalized))
	for key := range normalized {
		types = append(types, key)
	}
	sort.Strings(types)

	types1x1 := make([]string, 0, len(types))
	noReq1x1 := []string{}
	bigTypes := []string{}
	for _, buildingType := range types {
		fp := getFootprint(p, buildingType)
		if fp.W == 1 && fp.H == 1 {
			types1x1 = append(types1x1, buildingType)
			if len(normalized[buildingType].Requirements) == 0 {
				noReq1x1 = append(noReq1x1, buildingType)
			}
		} else {
			bigTypes = append(bigTypes, buildingType)
		}
	}
	sortByScore := func(items []string) {
		sort.SliceStable(items, func(i, j int) bool {
			return p.metaByKey[items[i]].objective > p.metaByKey[items[j]].objective
		})
	}
	sortByScore(noReq1x1)
	sortByScore(bigTypes)
	allTypes := append(append([]string{}, bigTypes...), types1x1...)

	addLog("Phase 0: Roads")
	placeRoads(grid, p)

	if len(noReq1x1) > 0 {
		bestBase := noReq1x1[0]
		addLog(fmt.Sprintf(
			"Phase 1: Fill base -> %s (%s net %s/tile)",
			bestBase,
			formatScore(float64(p.metaByKey[bestBase].netTarget)),
			p.objective.PrimaryResource,
		))
		for r := 0; r < height; r++ {
			for c := 0; c < width; c++ {
				if grid[r][c] == nil {
					placeBuilding(grid, p, bestBase, r, c)
				}
			}
		}
	} else {
		addLog("Phase 1: No eligible 1x1 base building found")
	}
	stabilizeGrid(grid, p)

	addLog(fmt.Sprintf("  Base score: %s", formatScore(totalScore(grid, p, width, height))))
	addLog("Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)")

	pass := 0
	improved := true
	for improved && pass < 120 {
		improved = false
		pass++

		for r := 0; r < height; r++ {
			for c := 0; c < width; c++ {
				cell := grid[r][c]
				if cell == nil || cell.Type == "road" || cell.Anchor != [2]int{r, c} {
					continue
				}
				fp := getFootprint(p, cell.Type)
				if fp.W != 1 || fp.H != 1 {
					continue
				}

				oldType := cell.Type
				before := stabilizedNeighborhoodScore(grid, p, r, c, p.maxRadius)
				bestDelta := 0.0
				bestType := ""
				for _, nextType := range types1x1 {
					if nextType == oldType {
						continue
					}
					grid[r][c] = &GridCell{Type: nextType, Anchor: [2]int{r, c}}
					if !meetsRequirementsPrepared(grid, p, nextType, r, c) {
						continue
					}
					delta := stabilizedNeighborhoodScore(grid, p, r, c, p.maxRadius) - before
					if delta > bestDelta+scoreEpsilon {
						bestDelta = delta
						bestType = nextType
					}
				}
				grid[r][c] = &GridCell{Type: oldType, Anchor: [2]int{r, c}}
				if bestType != "" {
					grid[r][c] = &GridCell{Type: bestType, Anchor: [2]int{r, c}}
					stabilizeGrid(grid, p)
					improved = true
				}
			}
		}

		for _, buildingType := range bigTypes {
			fp := getFootprint(p, buildingType)
			for r := 0; r <= height-fp.H; r++ {
				for c := 0; c <= width-fp.W; c++ {
					canReplace := true
					saved := make([]*GridCell, 0, fp.W*fp.H)
					for dr := 0; dr < fp.H && canReplace; dr++ {
						for dc := 0; dc < fp.W && canReplace; dc++ {
							cell := grid[r+dr][c+dc]
							saved = append(saved, cell)
							if cell == nil {
								continue
							}
							if cell.Type == "road" {
								canReplace = false
								continue
							}
							cellFp := getFootprint(p, cell.Type)
							if cellFp.W != 1 || cellFp.H != 1 || cell.Anchor != [2]int{r + dr, c + dc} {
								canReplace = false
							}
						}
					}
					if !canReplace {
						continue
					}

					evalR := p.maxRadius + maxInt(fp.W, fp.H)
					before := stabilizedNeighborhoodScore(grid, p, r, c, evalR)
					for dr := 0; dr < fp.H; dr++ {
						for dc := 0; dc < fp.W; dc++ {
							grid[r+dr][c+dc] = nil
						}
					}
					placeBuilding(grid, p, buildingType, r, c)
					if !meetsRequirementsPrepared(grid, p, buildingType, r, c) {
						index := 0
						for dr := 0; dr < fp.H; dr++ {
							for dc := 0; dc < fp.W; dc++ {
								grid[r+dr][c+dc] = saved[index]
								index++
							}
						}
						continue
					}
					after := stabilizedNeighborhoodScore(grid, p, r, c, evalR)
					if after > before+scoreEpsilon {
						stabilizeGrid(grid, p)
						improved = true
						continue
					}
					index := 0
					for dr := 0; dr < fp.H; dr++ {
						for dc := 0; dc < fp.W; dc++ {
							grid[r+dr][c+dc] = saved[index]
							index++
						}
					}
				}
			}
		}

		filled := fillEmptyPlacements(grid, p, width, height, allTypes)
		if filled > 0 {
			improved = true
		}

		if pass%3 == 0 {
			addLog(fmt.Sprintf("  Pass %d: %s", pass, formatScore(totalScore(grid, p, width, height))))
		}
	}

	addLog(fmt.Sprintf("  Converged after %d passes -> %s", pass, formatScore(totalScore(grid, p, width, height))))
	addLog("Phase 3: Pairwise swaps")

	swapCount := 0
	swapRound := 0
	swapImproved := true
	for swapImproved && swapRound < 6 {
		swapImproved = false
		swapRound++
		for r1 := 0; r1 < height; r1++ {
			for c1 := 0; c1 < width; c1++ {
				a := grid[r1][c1]
				if a == nil || a.Type == "road" || a.Anchor != [2]int{r1, c1} {
					continue
				}
				if getFootprint(p, a.Type).W != 1 {
					continue
				}
				searchRadius := p.maxRadius
				if searchRadius > 8 {
					searchRadius = 8
				}
				for r2 := maxInt(0, r1-searchRadius); r2 <= minInt(height-1, r1+searchRadius); r2++ {
					for c2 := maxInt(0, c1-searchRadius); c2 <= minInt(width-1, c1+searchRadius); c2++ {
						if r2 == r1 && c2 <= c1 {
							continue
						}
						b := grid[r2][c2]
						if b == nil || b.Type == "road" || b.Type == a.Type || b.Anchor != [2]int{r2, c2} {
							continue
						}
						if getFootprint(p, b.Type).W != 1 {
							continue
						}
						evalR := p.maxRadius + maxInt(absInt(r2-r1), absInt(c2-c1))
						mr := (r1 + r2) / 2
						mc := (c1 + c2) / 2
						before := stabilizedNeighborhoodScore(grid, p, mr, mc, evalR)
						aType := a.Type
						bType := b.Type
						grid[r1][c1] = &GridCell{Type: bType, Anchor: [2]int{r1, c1}}
						grid[r2][c2] = &GridCell{Type: aType, Anchor: [2]int{r2, c2}}
						after := stabilizedNeighborhoodScore(grid, p, mr, mc, evalR)
						if after > before+scoreEpsilon {
							stabilizeGrid(grid, p)
							swapImproved = true
							swapCount++
						} else {
							grid[r1][c1] = &GridCell{Type: aType, Anchor: [2]int{r1, c1}}
							grid[r2][c2] = &GridCell{Type: bType, Anchor: [2]int{r2, c2}}
						}
					}
				}
			}
		}
	}

	addLog(fmt.Sprintf("  %d swaps -> %s", swapCount, formatScore(totalScore(grid, p, width, height))))
	addLog("Phase 4: Final cleanup")

	finalReplacements := 0
	for r := 0; r < height; r++ {
		for c := 0; c < width; c++ {
			cell := grid[r][c]
			if cell == nil || cell.Type == "road" || cell.Anchor != [2]int{r, c} {
				continue
			}
			if getFootprint(p, cell.Type).W != 1 {
				continue
			}
			oldType := cell.Type
			before := stabilizedNeighborhoodScore(grid, p, r, c, p.maxRadius)
			bestDelta := 0.0
			bestType := ""
			for _, nextType := range types1x1 {
				if nextType == oldType {
					continue
				}
				grid[r][c] = &GridCell{Type: nextType, Anchor: [2]int{r, c}}
				if !meetsRequirementsPrepared(grid, p, nextType, r, c) {
					continue
				}
				delta := stabilizedNeighborhoodScore(grid, p, r, c, p.maxRadius) - before
				if delta > bestDelta+scoreEpsilon {
					bestDelta = delta
					bestType = nextType
				}
			}
			grid[r][c] = &GridCell{Type: oldType, Anchor: [2]int{r, c}}
			if bestType != "" {
				grid[r][c] = &GridCell{Type: bestType, Anchor: [2]int{r, c}}
				stabilizeGrid(grid, p)
				finalReplacements++
			}
		}
	}

	refilled := fillEmptyPlacements(grid, p, width, height, allTypes)
	stabilizeGrid(grid, p)
	saturated := fillPositiveNetPlacements(grid, p, width, height, allTypes)
	stabilizeGrid(grid, p)

	score := totalScore(grid, p, width, height)
	addLog(fmt.Sprintf("  %d final replacements, %d refills, %d saturations -> %s", finalReplacements, refilled, saturated, formatScore(score)))
	addLog("Done")

	return Result{
		Grid:  cloneGrid(grid),
		Log:   append([]string(nil), logLines...),
		Score: score,
	}, nil
}

func cloneGrid(grid Grid) Grid {
	out := make(Grid, len(grid))
	for r := range grid {
		out[r] = make([]*GridCell, len(grid[r]))
		for c := range grid[r] {
			if grid[r][c] == nil {
				continue
			}
			cell := *grid[r][c]
			out[r][c] = &cell
		}
	}
	return out
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}
