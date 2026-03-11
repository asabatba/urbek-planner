package optimizer

import (
	"fmt"
	"math"
	"runtime"
	"sort"
	"strings"
	"sync"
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

type ResultStats struct {
	Production  ResourceMap `json:"production"`
	Consumption ResourceMap `json:"consumption"`
	Storage     ResourceMap `json:"storage"`
	Residents   int         `json:"residents"`
	Happiness   int         `json:"happiness"`
	Active      int         `json:"active"`
	Inactive    int         `json:"inactive"`
	Tiles       int         `json:"tiles"`
	RoadTiles   int         `json:"roadTiles"`
}

type ResultCount struct {
	Type   string `json:"type"`
	Count  int    `json:"count"`
	Active int    `json:"active"`
}

type BuildingState struct {
	Type      string    `json:"type"`
	Anchor    [2]int    `json:"anchor"`
	Footprint Footprint `json:"footprint"`
	Active    bool      `json:"active"`
}

type Result struct {
	Grid           Grid            `json:"grid"`
	Log            []string        `json:"log"`
	Score          float64         `json:"score"`
	Stats          ResultStats     `json:"stats"`
	Counts         []ResultCount   `json:"counts"`
	BuildingStates []BuildingState `json:"buildingStates"`
}

type objectiveConfig struct {
	PrimaryResource string
}

type objectiveMetrics struct {
	net   int
	tiles int
}

func (m objectiveMetrics) Score() float64 {
	return float64(m.net)
}

func (m objectiveMetrics) Density() float64 {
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

type anchorSnapshot struct {
	exists bool
	typ    string
}

type trialTxn struct {
	startMetrics   objectiveMetrics
	touchedCells   map[int]*GridCell
	touchedAnchors map[int]anchorSnapshot
}

type optimizerState struct {
	p           prepared
	width       int
	height      int
	grid        Grid
	anchors     map[int]string
	typeAnchors map[string]map[int]struct{}
	metrics     objectiveMetrics
	roadDist    [][]int
	collectSeen map[int]uint32
	collectMark uint32
	collectBuf  []int
	anchorBuf   []int
}

func defaultObjective() objectiveConfig {
	return objectiveConfig{PrimaryResource: "food"}
}

func formatScore(score float64) string {
	return fmt.Sprintf("%.2f", score)
}

func compareMetrics(a, b objectiveMetrics) int {
	if a.net != b.net {
		if a.net > b.net {
			return 1
		}
		return -1
	}
	if a.tiles != b.tiles {
		if a.tiles > b.tiles {
			return 1
		}
		return -1
	}
	if a.tiles == 0 || b.tiles == 0 {
		return 0
	}
	left := int64(a.net) * int64(b.tiles)
	right := int64(b.net) * int64(a.tiles)
	if left > right {
		return 1
	}
	if left < right {
		return -1
	}
	return 0
}

func compareBuildingMeta(a, b meta) int {
	return compareMetrics(
		objectiveMetrics{net: a.netTarget, tiles: a.fp.W * a.fp.H},
		objectiveMetrics{net: b.netTarget, tiles: b.fp.W * b.fp.H},
	)
}

func anchorKey(r, c int) int {
	return r*10000 + c
}

func decodeAnchor(key int) (int, int) {
	return key / 10000, key % 10000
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
		metaByKey[key] = meta{
			fp:        fp,
			netTarget: netTarget,
			objective: float64(netTarget) / float64(fp.W*fp.H),
		}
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

func newOptimizerState(width, height int, p prepared) *optimizerState {
	roadDist := make([][]int, height)
	for r := 0; r < height; r++ {
		roadDist[r] = make([]int, width)
		for c := 0; c < width; c++ {
			roadDist[r][c] = math.MaxInt
		}
	}
	return &optimizerState{
		p:           p,
		width:       width,
		height:      height,
		grid:        makeGrid(width, height),
		anchors:     map[int]string{},
		typeAnchors: map[string]map[int]struct{}{},
		roadDist:    roadDist,
		collectSeen: map[int]uint32{},
	}
}

func (s *optimizerState) score() float64 {
	return s.metrics.Score()
}

func (s *optimizerState) beginTrial() *trialTxn {
	return &trialTxn{
		startMetrics:   s.metrics,
		touchedCells:   map[int]*GridCell{},
		touchedAnchors: map[int]anchorSnapshot{},
	}
}

func (tx *trialTxn) markCell(s *optimizerState, r, c int) {
	if tx == nil {
		return
	}
	key := anchorKey(r, c)
	if _, ok := tx.touchedCells[key]; ok {
		return
	}
	tx.touchedCells[key] = s.grid[r][c]
}

func (tx *trialTxn) markAnchor(s *optimizerState, key int) {
	if tx == nil {
		return
	}
	if _, ok := tx.touchedAnchors[key]; ok {
		return
	}
	typ, exists := s.anchors[key]
	tx.touchedAnchors[key] = anchorSnapshot{exists: exists, typ: typ}
}

func (tx *trialTxn) rollback(s *optimizerState) {
	for key, snapshot := range tx.touchedAnchors {
		if current, ok := s.anchors[key]; ok {
			delete(s.anchors, key)
			delete(s.typeAnchors[current], key)
		}
		if snapshot.exists {
			s.anchors[key] = snapshot.typ
			if s.typeAnchors[snapshot.typ] == nil {
				s.typeAnchors[snapshot.typ] = map[int]struct{}{}
			}
			s.typeAnchors[snapshot.typ][key] = struct{}{}
		}
	}
	for key, cell := range tx.touchedCells {
		r, c := decodeAnchor(key)
		s.grid[r][c] = cell
	}
	s.metrics = tx.startMetrics
}

func (s *optimizerState) setCell(tx *trialTxn, r, c int, cell *GridCell) {
	if tx != nil {
		tx.markCell(s, r, c)
	}
	s.grid[r][c] = cell
}

func (s *optimizerState) addBuilding(tx *trialTxn, buildingType string, r, c int) {
	key := anchorKey(r, c)
	if tx != nil {
		tx.markAnchor(s, key)
	}
	s.anchors[key] = buildingType
	if s.typeAnchors[buildingType] == nil {
		s.typeAnchors[buildingType] = map[int]struct{}{}
	}
	s.typeAnchors[buildingType][key] = struct{}{}

	meta := s.p.metaByKey[buildingType]
	s.metrics.net += meta.netTarget
	s.metrics.tiles += meta.fp.W * meta.fp.H
	anchor := [2]int{r, c}
	for dr := 0; dr < meta.fp.H; dr++ {
		for dc := 0; dc < meta.fp.W; dc++ {
			s.setCell(tx, r+dr, c+dc, &GridCell{Type: buildingType, Anchor: anchor})
		}
	}
}

func (s *optimizerState) removeAnchor(tx *trialTxn, key int) {
	buildingType, ok := s.anchors[key]
	if !ok {
		return
	}
	if tx != nil {
		tx.markAnchor(s, key)
	}
	delete(s.anchors, key)
	delete(s.typeAnchors[buildingType], key)

	r, c := decodeAnchor(key)
	fp := s.p.metaByKey[buildingType].fp
	s.metrics.net -= s.p.metaByKey[buildingType].netTarget
	s.metrics.tiles -= fp.W * fp.H
	for dr := 0; dr < fp.H; dr++ {
		for dc := 0; dc < fp.W; dc++ {
			s.setCell(tx, r+dr, c+dc, nil)
		}
	}
}

func (s *optimizerState) placeRoads() {
	minDist := math.MaxInt
	for _, def := range s.p.defs {
		if def.Constraints != nil && def.Constraints.RoadDistanceMax != nil && *def.Constraints.RoadDistanceMax < minDist {
			minDist = *def.Constraints.RoadDistanceMax
		}
	}
	if minDist == math.MaxInt {
		return
	}
	spacing := 2*minDist + 1
	for r := minDist; r < s.height; r += spacing {
		for c := 0; c < s.width; c++ {
			s.grid[r][c] = &GridCell{Type: "road", Anchor: [2]int{r, c}}
		}
	}
	s.rebuildRoadDistances()
}

func (s *optimizerState) rebuildRoadDistances() {
	roads := make([][2]int, 0)
	for r := 0; r < s.height; r++ {
		for c := 0; c < s.width; c++ {
			if s.grid[r][c] != nil && s.grid[r][c].Type == "road" {
				roads = append(roads, [2]int{r, c})
			}
		}
	}
	for r := 0; r < s.height; r++ {
		for c := 0; c < s.width; c++ {
			best := math.MaxInt
			for _, road := range roads {
				d := maxInt(absInt(road[0]-r), absInt(road[1]-c))
				if d < best {
					best = d
				}
			}
			s.roadDist[r][c] = best
		}
	}
}

func rectanglesWithinRadius(r1, c1, w1, h1, r2, c2, w2, h2, radius int) bool {
	b1r := r1 + h1 - 1
	b1c := c1 + w1 - 1
	b2r := r2 + h2 - 1
	b2c := c2 + w2 - 1

	dr := 0
	if r2 > b1r {
		dr = r2 - b1r
	} else if r1 > b2r {
		dr = r1 - b2r
	}
	dc := 0
	if c2 > b1c {
		dc = c2 - b1c
	} else if c1 > b2c {
		dc = c1 - b2c
	}
	return maxInt(dr, dc) <= radius
}

func (s *optimizerState) countInRadius(targetType string, r, c, bw, bh, radius int, selfKey int) int {
	targets := s.typeAnchors[targetType]
	if len(targets) == 0 {
		return 0
	}
	targetFp := getFootprint(s.p, targetType)
	count := 0
	for key := range targets {
		if key == selfKey {
			continue
		}
		tr, tc := decodeAnchor(key)
		if rectanglesWithinRadius(r, c, bw, bh, tr, tc, targetFp.W, targetFp.H, radius) {
			count++
		}
	}
	return count
}

func (s *optimizerState) nearestRoadDist(r, c, bw, bh int) int {
	best := math.MaxInt
	for br := r; br < r+bh; br++ {
		for bc := c; bc < c+bw; bc++ {
			if s.roadDist[br][bc] < best {
				best = s.roadDist[br][bc]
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

func (s *optimizerState) meetsRequirements(buildingType string, r, c int) bool {
	def, ok := s.p.defs[buildingType]
	if !ok {
		return false
	}
	fp := getFootprint(s.p, buildingType)
	selfKey := anchorKey(r, c)
	for _, req := range def.Requirements {
		switch req.Type {
		case "count":
			count := s.countInRadius(req.Target, r, c, fp.W, fp.H, req.Radius, selfKey)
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

func (s *optimizerState) isActive(buildingType string, r, c int) bool {
	def, ok := s.p.defs[buildingType]
	if !ok {
		return false
	}
	fp := getFootprint(s.p, buildingType)
	if def.Constraints != nil && def.Constraints.RoadDistanceMax != nil {
		if s.nearestRoadDist(r, c, fp.W, fp.H) > *def.Constraints.RoadDistanceMax {
			return false
		}
	}
	return true
}

func (s *optimizerState) isValidAnchor(key int) bool {
	buildingType, ok := s.anchors[key]
	if !ok {
		return false
	}
	r, c := decodeAnchor(key)
	return s.meetsRequirements(buildingType, r, c) && s.isActive(buildingType, r, c)
}

func (s *optimizerState) sorted1x1Anchors() []int {
	keys := s.anchorBuf[:0]
	for key, buildingType := range s.anchors {
		if getFootprint(s.p, buildingType) != (Footprint{W: 1, H: 1}) {
			continue
		}
		keys = append(keys, key)
	}
	sort.Ints(keys)
	s.anchorBuf = keys
	return keys
}

func (s *optimizerState) collectAnchors(minR, minC, maxR, maxC int) []int {
	minR = maxInt(0, minR)
	minC = maxInt(0, minC)
	maxR = minInt(s.height-1, maxR)
	maxC = minInt(s.width-1, maxC)
	if minR > maxR || minC > maxC {
		return nil
	}
	s.collectMark++
	if s.collectMark == 0 {
		s.collectSeen = make(map[int]uint32, len(s.anchors)*2+1)
		s.collectMark = 1
	}
	mark := s.collectMark
	keys := s.collectBuf[:0]
	for r := minR; r <= maxR; r++ {
		for c := minC; c <= maxC; c++ {
			cell := s.grid[r][c]
			if cell == nil || cell.Type == "road" {
				continue
			}
			key := anchorKey(cell.Anchor[0], cell.Anchor[1])
			if s.collectSeen[key] == mark {
				continue
			}
			s.collectSeen[key] = mark
			keys = append(keys, key)
		}
	}
	s.collectBuf = keys
	return keys
}

func (s *optimizerState) enqueueAffected(queue []int, queued map[int]struct{}, r, c, w, h int) []int {
	pad := s.p.maxRadius + maxInt(w, h)
	keys := s.collectAnchors(r-pad, c-pad, r+h-1+pad, c+w-1+pad)
	for _, key := range keys {
		if _, ok := queued[key]; ok {
			continue
		}
		queued[key] = struct{}{}
		queue = append(queue, key)
	}
	return queue
}

func (s *optimizerState) affectedSeedsForBounds(minR, minC, maxR, maxC int) []int {
	if minR > maxR || minC > maxC {
		return nil
	}
	return s.collectAnchors(
		minR-s.p.maxRadius,
		minC-s.p.maxRadius,
		maxR+s.p.maxRadius,
		maxC+s.p.maxRadius,
	)
}

func (s *optimizerState) stabilizeBounds(tx *trialTxn, minR, minC, maxR, maxC int) {
	s.stabilizeFrom(tx, s.affectedSeedsForBounds(minR, minC, maxR, maxC))
}

func (s *optimizerState) stabilizeFrom(tx *trialTxn, seeds []int) {
	queue := make([]int, 0, len(seeds))
	queued := map[int]struct{}{}
	for _, key := range seeds {
		if _, ok := s.anchors[key]; !ok {
			continue
		}
		if _, ok := queued[key]; ok {
			continue
		}
		queued[key] = struct{}{}
		queue = append(queue, key)
	}
	for len(queue) > 0 {
		key := queue[len(queue)-1]
		queue = queue[:len(queue)-1]
		delete(queued, key)
		buildingType, ok := s.anchors[key]
		if !ok {
			continue
		}
		if s.isValidAnchor(key) {
			continue
		}
		r, c := decodeAnchor(key)
		fp := getFootprint(s.p, buildingType)
		s.removeAnchor(tx, key)
		queue = s.enqueueAffected(queue, queued, r, c, fp.W, fp.H)
	}
}

func (s *optimizerState) stabilizeAll(tx *trialTxn) {
	seeds := make([]int, 0, len(s.anchors))
	for key := range s.anchors {
		seeds = append(seeds, key)
	}
	s.stabilizeFrom(tx, seeds)
}

func (s *optimizerState) canPlaceOnEmpty(buildingType string, r, c int) bool {
	fp := getFootprint(s.p, buildingType)
	if r+fp.H > s.height || c+fp.W > s.width {
		return false
	}
	for dr := 0; dr < fp.H; dr++ {
		for dc := 0; dc < fp.W; dc++ {
			if s.grid[r+dr][c+dc] != nil {
				return false
			}
		}
	}
	return s.meetsRequirements(buildingType, r, c) && s.isActive(buildingType, r, c)
}

func (s *optimizerState) canReplaceAnchorWith(key int, nextType string) bool {
	currentType, ok := s.anchors[key]
	if !ok {
		return false
	}
	r, c := decodeAnchor(key)
	currentFp := getFootprint(s.p, currentType)
	nextFp := getFootprint(s.p, nextType)
	if r+nextFp.H > s.height || c+nextFp.W > s.width {
		return false
	}
	for dr := 0; dr < nextFp.H; dr++ {
		for dc := 0; dc < nextFp.W; dc++ {
			cell := s.grid[r+dr][c+dc]
			if cell == nil {
				continue
			}
			if cell.Type == "road" || anchorKey(cell.Anchor[0], cell.Anchor[1]) != key {
				return false
			}
		}
	}
	for dr := nextFp.H; dr < currentFp.H; dr++ {
		for dc := 0; dc < currentFp.W; dc++ {
			cell := s.grid[r+dr][c+dc]
			if cell == nil {
				continue
			}
			if cell.Type == "road" || anchorKey(cell.Anchor[0], cell.Anchor[1]) != key {
				return false
			}
		}
	}
	for dr := 0; dr < minInt(nextFp.H, currentFp.H); dr++ {
		for dc := nextFp.W; dc < currentFp.W; dc++ {
			cell := s.grid[r+dr][c+dc]
			if cell == nil {
				continue
			}
			if cell.Type == "road" || anchorKey(cell.Anchor[0], cell.Anchor[1]) != key {
				return false
			}
		}
	}
	return s.meetsRequirements(nextType, r, c) && s.isActive(nextType, r, c)
}

func (s *optimizerState) trialPlace(buildingType string, r, c int) (objectiveMetrics, bool) {
	tx := s.beginTrial()
	s.addBuilding(tx, buildingType, r, c)
	fp := getFootprint(s.p, buildingType)
	s.stabilizeBounds(tx, r, c, r+fp.H-1, c+fp.W-1)
	ok := s.anchors[anchorKey(r, c)] == buildingType
	metrics := s.metrics
	tx.rollback(s)
	return metrics, ok
}

func (s *optimizerState) commitPlace(buildingType string, r, c int) bool {
	s.addBuilding(nil, buildingType, r, c)
	fp := getFootprint(s.p, buildingType)
	s.stabilizeBounds(nil, r, c, r+fp.H-1, c+fp.W-1)
	return s.anchors[anchorKey(r, c)] == buildingType
}

func (s *optimizerState) trialReplaceOne(key int, nextType string) (objectiveMetrics, bool) {
	if !s.canReplaceAnchorWith(key, nextType) {
		return s.metrics, false
	}
	currentType, ok := s.anchors[key]
	if !ok {
		return s.metrics, false
	}
	r, c := decodeAnchor(key)
	currentFp := getFootprint(s.p, currentType)
	tx := s.beginTrial()
	s.removeAnchor(tx, key)
	s.addBuilding(tx, nextType, r, c)
	nextFp := getFootprint(s.p, nextType)
	maxR := maxInt(r+currentFp.H-1, r+nextFp.H-1)
	maxC := maxInt(c+currentFp.W-1, c+nextFp.W-1)
	s.stabilizeBounds(tx, r, c, maxR, maxC)
	ok = s.anchors[key] == nextType
	metrics := s.metrics
	tx.rollback(s)
	return metrics, ok
}

func (s *optimizerState) commitReplaceOne(key int, nextType string) bool {
	if !s.canReplaceAnchorWith(key, nextType) {
		return false
	}
	currentType, ok := s.anchors[key]
	if !ok {
		return false
	}
	r, c := decodeAnchor(key)
	currentFp := getFootprint(s.p, currentType)
	s.removeAnchor(nil, key)
	s.addBuilding(nil, nextType, r, c)
	nextFp := getFootprint(s.p, nextType)
	maxR := maxInt(r+currentFp.H-1, r+nextFp.H-1)
	maxC := maxInt(c+currentFp.W-1, c+nextFp.W-1)
	s.stabilizeBounds(nil, r, c, maxR, maxC)
	return s.anchors[key] == nextType
}

func (s *optimizerState) trialPromote(buildingType string, r, c int, footprintAnchors []int) (objectiveMetrics, bool) {
	tx := s.beginTrial()
	for _, key := range footprintAnchors {
		s.removeAnchor(tx, key)
	}
	s.addBuilding(tx, buildingType, r, c)
	fp := getFootprint(s.p, buildingType)
	s.stabilizeBounds(tx, r, c, r+fp.H-1, c+fp.W-1)
	ok := s.anchors[anchorKey(r, c)] == buildingType
	metrics := s.metrics
	tx.rollback(s)
	return metrics, ok
}

func (s *optimizerState) commitPromote(buildingType string, r, c int, footprintAnchors []int) bool {
	for _, key := range footprintAnchors {
		s.removeAnchor(nil, key)
	}
	s.addBuilding(nil, buildingType, r, c)
	fp := getFootprint(s.p, buildingType)
	s.stabilizeBounds(nil, r, c, r+fp.H-1, c+fp.W-1)
	return s.anchors[anchorKey(r, c)] == buildingType
}

func (s *optimizerState) trialSwap(keyA, keyB int) (objectiveMetrics, bool) {
	typeA, okA := s.anchors[keyA]
	typeB, okB := s.anchors[keyB]
	if !okA || !okB {
		return s.metrics, false
	}
	r1, c1 := decodeAnchor(keyA)
	r2, c2 := decodeAnchor(keyB)
	fpA := getFootprint(s.p, typeA)
	fpB := getFootprint(s.p, typeB)
	tx := s.beginTrial()
	s.removeAnchor(tx, keyA)
	s.removeAnchor(tx, keyB)
	s.addBuilding(tx, typeB, r1, c1)
	s.addBuilding(tx, typeA, r2, c2)
	minR := minInt(r1, r2)
	minC := minInt(c1, c2)
	maxR := maxInt(r1+fpB.H-1, r2+fpA.H-1)
	maxC := maxInt(c1+fpB.W-1, c2+fpA.W-1)
	s.stabilizeBounds(tx, minR, minC, maxR, maxC)
	ok := s.anchors[keyA] == typeB && s.anchors[keyB] == typeA
	metrics := s.metrics
	tx.rollback(s)
	return metrics, ok
}

func (s *optimizerState) commitSwap(keyA, keyB int) bool {
	typeA, okA := s.anchors[keyA]
	typeB, okB := s.anchors[keyB]
	if !okA || !okB {
		return false
	}
	r1, c1 := decodeAnchor(keyA)
	r2, c2 := decodeAnchor(keyB)
	fpA := getFootprint(s.p, typeA)
	fpB := getFootprint(s.p, typeB)
	s.removeAnchor(nil, keyA)
	s.removeAnchor(nil, keyB)
	s.addBuilding(nil, typeB, r1, c1)
	s.addBuilding(nil, typeA, r2, c2)
	minR := minInt(r1, r2)
	minC := minInt(c1, c2)
	maxR := maxInt(r1+fpB.H-1, r2+fpA.H-1)
	maxC := maxInt(c1+fpB.W-1, c2+fpA.W-1)
	s.stabilizeBounds(nil, minR, minC, maxR, maxC)
	return s.anchors[keyA] == typeB && s.anchors[keyB] == typeA
}

func (s *optimizerState) fillEmptyPlacements(buildingTypes []string) int {
	placements := 0
	for {
		improved := false
		currentMetrics := s.metrics
		for r := 0; r < s.height; r++ {
			for c := 0; c < s.width; c++ {
				if s.grid[r][c] != nil {
					continue
				}
				bestType := ""
				bestMetrics := currentMetrics
				for _, buildingType := range buildingTypes {
					if !s.canPlaceOnEmpty(buildingType, r, c) {
						continue
					}
					metrics, ok := s.trialPlace(buildingType, r, c)
					if ok && compareMetrics(metrics, bestMetrics) > 0 {
						bestMetrics = metrics
						bestType = buildingType
					}
				}
				if bestType == "" {
					continue
				}
				if s.commitPlace(bestType, r, c) {
					placements++
					improved = true
					currentMetrics = s.metrics
				}
			}
		}
		if !improved {
			return placements
		}
	}
}

func (s *optimizerState) fillPositiveNetPlacements(buildingTypes []string) int {
	placements := 0
	for {
		improved := false
		currentMetrics := s.metrics
		for r := 0; r < s.height; r++ {
			for c := 0; c < s.width; c++ {
				if s.grid[r][c] != nil {
					continue
				}
				bestType := ""
				bestMetrics := currentMetrics
				for _, buildingType := range buildingTypes {
					if s.p.metaByKey[buildingType].netTarget <= 0 || !s.canPlaceOnEmpty(buildingType, r, c) {
						continue
					}
					metrics, ok := s.trialPlace(buildingType, r, c)
					if ok && compareMetrics(metrics, bestMetrics) > 0 {
						bestMetrics = metrics
						bestType = buildingType
					}
				}
				if bestType == "" {
					continue
				}
				if s.commitPlace(bestType, r, c) {
					placements++
					improved = true
					currentMetrics = s.metrics
				}
			}
		}
		if !improved {
			return placements
		}
	}
}

func IsActive(grid Grid, defs BuildingDefs, buildingType string, r, c int) bool {
	p := prepare(defs)
	return buildStateFromGrid(grid, p).isActive(buildingType, r, c)
}

func buildStateFromGrid(grid Grid, p prepared) *optimizerState {
	state := newOptimizerState(len(grid[0]), len(grid), p)
	state.grid = cloneGrid(grid)
	for r := 0; r < len(grid); r++ {
		for c := 0; c < len(grid[0]); c++ {
			cell := grid[r][c]
			if cell == nil || cell.Type == "road" || cell.Anchor != [2]int{r, c} {
				continue
			}
			state.anchors[anchorKey(r, c)] = cell.Type
			if state.typeAnchors[cell.Type] == nil {
				state.typeAnchors[cell.Type] = map[int]struct{}{}
			}
			state.typeAnchors[cell.Type][anchorKey(r, c)] = struct{}{}
			meta := p.metaByKey[cell.Type]
			state.metrics.net += meta.netTarget
			state.metrics.tiles += meta.fp.W * meta.fp.H
		}
	}
	state.rebuildRoadDistances()
	return state
}

func syncGridFromState(dst Grid, state *optimizerState) {
	next := cloneGrid(state.grid)
	for r := range dst {
		copy(dst[r], next[r])
	}
}

func placeBuilding(grid Grid, p prepared, buildingType string, r, c int) {
	state := buildStateFromGrid(grid, p)
	state.addBuilding(nil, buildingType, r, c)
	syncGridFromState(grid, state)
}

func removeBuilding(grid Grid, p prepared, r, c int) {
	state := buildStateFromGrid(grid, p)
	state.removeAnchor(nil, anchorKey(r, c))
	syncGridFromState(grid, state)
}

func stabilizeGrid(grid Grid, p prepared) bool {
	state := buildStateFromGrid(grid, p)
	before := len(state.anchors)
	state.stabilizeAll(nil)
	syncGridFromState(grid, state)
	return len(state.anchors) != before
}

func canPlaceOnEmpty(grid Grid, p prepared, buildingType string, r, c, width, height int) bool {
	return buildStateFromGrid(grid, p).canPlaceOnEmpty(buildingType, r, c)
}

func fillEmptyPlacements(grid Grid, p prepared, width, height int, buildingTypes []string) int {
	state := buildStateFromGrid(grid, p)
	placements := state.fillEmptyPlacements(buildingTypes)
	syncGridFromState(grid, state)
	return placements
}

func fillPositiveNetPlacements(grid Grid, p prepared, width, height int, buildingTypes []string) int {
	state := buildStateFromGrid(grid, p)
	placements := state.fillPositiveNetPlacements(buildingTypes)
	syncGridFromState(grid, state)
	return placements
}

func totalScore(grid Grid, p prepared, width, height int) float64 {
	state := buildStateFromGrid(grid, p)
	state.stabilizeAll(nil)
	return state.score()
}

func copyResourceMap(src ResourceMap) ResourceMap {
	dst := make(ResourceMap, len(src))
	for k, v := range src {
		dst[k] = v
	}
	return dst
}

func buildResultMetadata(grid Grid, p prepared, width, height int) (ResultStats, []ResultCount, []BuildingState) {
	state := buildStateFromGrid(grid, p)
	stats := ResultStats{
		Production:  ResourceMap{},
		Consumption: ResourceMap{},
		Storage:     ResourceMap{},
	}
	counts := map[string]*ResultCount{}
	buildingStates := make([]BuildingState, 0)
	anchors := make([][2]int, 0)

	for r := 0; r < height; r++ {
		for c := 0; c < width; c++ {
			cell := grid[r][c]
			if cell != nil && cell.Type == "road" {
				stats.RoadTiles++
			}
			if cell == nil || cell.Type == "road" || cell.Anchor != [2]int{r, c} {
				continue
			}
			anchors = append(anchors, [2]int{r, c})
		}
	}
	sort.Slice(anchors, func(i, j int) bool {
		if anchors[i][0] == anchors[j][0] {
			return anchors[i][1] < anchors[j][1]
		}
		return anchors[i][0] < anchors[j][0]
	})

	for _, anchor := range anchors {
		r, c := anchor[0], anchor[1]
		buildingType := grid[r][c].Type
		def := p.defs[buildingType]
		fp := getFootprint(p, buildingType)
		active := state.isValidAnchor(anchorKey(r, c))

		stats.Tiles++
		count := counts[buildingType]
		if count == nil {
			count = &ResultCount{Type: buildingType}
			counts[buildingType] = count
		}
		count.Count++

		if active {
			stats.Active++
			count.Active++
			for k, v := range def.Production {
				stats.Production[k] += v
			}
			for k, v := range def.Consumption {
				stats.Consumption[k] += v
			}
			for k, v := range def.Storage {
				stats.Storage[k] += v
			}
			stats.Residents += def.Residents
			stats.Happiness += def.Happiness
		} else {
			stats.Inactive++
		}

		buildingStates = append(buildingStates, BuildingState{
			Type:      buildingType,
			Anchor:    [2]int{r, c},
			Footprint: fp,
			Active:    active,
		})
	}

	countList := make([]ResultCount, 0, len(counts))
	for _, count := range counts {
		countList = append(countList, *count)
	}
	sort.Slice(countList, func(i, j int) bool {
		if countList[i].Count == countList[j].Count {
			return countList[i].Type < countList[j].Type
		}
		return countList[i].Count > countList[j].Count
	})

	stats.Production = copyResourceMap(stats.Production)
	stats.Consumption = copyResourceMap(stats.Consumption)
	stats.Storage = copyResourceMap(stats.Storage)
	return stats, countList, buildingStates
}

type strategyCandidate struct {
	label string
	defs  BuildingDefs
}

type baseCandidate struct {
	label        string
	baseBuilding string
	defs         BuildingDefs
}

func buildStrategyCandidates(defs BuildingDefs) []strategyCandidate {
	keys := make([]string, 0, len(defs))
	for key := range defs {
		keys = append(keys, key)
	}
	sort.Strings(keys)

	dependents := map[string][]string{}
	for key, def := range defs {
		for _, req := range def.Requirements {
			if req.Type != "count" {
				continue
			}
			if _, ok := defs[req.Target]; !ok {
				continue
			}
			dependents[req.Target] = append(dependents[req.Target], key)
		}
	}
	for target := range dependents {
		sort.Strings(dependents[target])
	}

	candidates := []strategyCandidate{{defs: defs}}
	seen := map[string]struct{}{}
	for _, key := range keys {
		if len(dependents[key]) == 0 {
			continue
		}
		queue := []string{key}
		excluded := map[string]struct{}{}
		for len(queue) > 0 {
			current := queue[len(queue)-1]
			queue = queue[:len(queue)-1]
			if _, ok := excluded[current]; ok {
				continue
			}
			excluded[current] = struct{}{}
			for _, next := range dependents[current] {
				if _, ok := excluded[next]; ok {
					continue
				}
				queue = append(queue, next)
			}
		}

		excludedKeys := make([]string, 0, len(excluded))
		for excludedKey := range excluded {
			excludedKeys = append(excludedKeys, excludedKey)
		}
		sort.Strings(excludedKeys)
		if len(excludedKeys) == 0 || len(excludedKeys) == len(defs) {
			continue
		}
		seenKey := strings.Join(excludedKeys, "|")
		if _, ok := seen[seenKey]; ok {
			continue
		}
		seen[seenKey] = struct{}{}

		nextDefs := make(BuildingDefs, len(defs)-len(excludedKeys))
		for _, currentKey := range keys {
			if _, skip := excluded[currentKey]; skip {
				continue
			}
			nextDefs[currentKey] = defs[currentKey]
		}
		if len(nextDefs) == 0 {
			continue
		}

		candidates = append(candidates, strategyCandidate{
			label: fmt.Sprintf("exclude %s", strings.Join(excludedKeys, ", ")),
			defs:  nextDefs,
		})
	}

	return candidates
}

func buildBaseCandidates(defs BuildingDefs) []baseCandidate {
	p := prepare(defs)
	noReqPositive1x1 := make([]string, 0, len(defs))
	for key, def := range defs {
		if len(def.Requirements) != 0 {
			continue
		}
		fp := getFootprint(p, key)
		if fp != (Footprint{W: 1, H: 1}) {
			continue
		}
		if p.metaByKey[key].netTarget <= 0 {
			continue
		}
		noReqPositive1x1 = append(noReqPositive1x1, key)
	}
	sort.SliceStable(noReqPositive1x1, func(i, j int) bool {
		return compareBuildingMeta(p.metaByKey[noReqPositive1x1[i]], p.metaByKey[noReqPositive1x1[j]]) > 0
	})
	if len(noReqPositive1x1) == 0 {
		return []baseCandidate{{defs: defs}}
	}

	candidates := make([]baseCandidate, 0, len(noReqPositive1x1))
	for index, buildingType := range noReqPositive1x1 {
		candidateDefs := make(BuildingDefs, len(defs))
		for key, def := range defs {
			candidateDefs[key] = def
		}
		for _, otherType := range noReqPositive1x1 {
			if otherType == buildingType {
				continue
			}
			delete(candidateDefs, otherType)
		}
		candidate := baseCandidate{baseBuilding: buildingType, defs: candidateDefs}
		if index != 0 {
			candidate.label = fmt.Sprintf("base %s", buildingType)
		}
		candidates = append(candidates, candidate)
	}
	return candidates
}

func joinCandidateLabels(parts ...string) string {
	labels := make([]string, 0, len(parts))
	for _, part := range parts {
		if part == "" {
			continue
		}
		labels = append(labels, part)
	}
	return strings.Join(labels, " | ")
}

func resultOccupiedTiles(result Result) int {
	tiles := 0
	for r := range result.Grid {
		for c := range result.Grid[r] {
			cell := result.Grid[r][c]
			if cell == nil || cell.Type == "road" {
				continue
			}
			tiles++
		}
	}
	return tiles
}

func compareFloat(a, b float64) int {
	const epsilon = 1e-9
	if math.Abs(a-b) <= epsilon {
		return 0
	}
	if a > b {
		return 1
	}
	return -1
}

func compareResults(a, b Result) int {
	if cmp := compareFloat(a.Score, b.Score); cmp != 0 {
		return cmp
	}
	aTiles := resultOccupiedTiles(a)
	bTiles := resultOccupiedTiles(b)
	if aTiles != bTiles {
		if aTiles > bTiles {
			return 1
		}
		return -1
	}
	aDensity := 0.0
	if aTiles > 0 {
		aDensity = a.Score / float64(aTiles)
	}
	bDensity := 0.0
	if bTiles > 0 {
		bDensity = b.Score / float64(bTiles)
	}
	return compareFloat(aDensity, bDensity)
}

func runSingle(width, height int, normalized BuildingDefs, baseBuilding string) (Result, error) {
	p := prepare(normalized)
	state := newOptimizerState(width, height, p)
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
	bigTypes := []string{}
	for _, buildingType := range types {
		fp := getFootprint(p, buildingType)
		if fp.W == 1 && fp.H == 1 {
			types1x1 = append(types1x1, buildingType)
		} else {
			bigTypes = append(bigTypes, buildingType)
		}
	}
	sortByScore := func(items []string) {
		sort.SliceStable(items, func(i, j int) bool {
			return compareBuildingMeta(p.metaByKey[items[i]], p.metaByKey[items[j]]) > 0
		})
	}
	sortByScore(bigTypes)
	allTypes := append(append([]string{}, bigTypes...), types1x1...)

	addLog("Phase 0: Roads")
	state.placeRoads()

	if baseBuilding != "" {
		addLog(fmt.Sprintf(
			"Phase 1: Fill base -> %s (%s net %s)",
			baseBuilding,
			formatScore(float64(p.metaByKey[baseBuilding].netTarget)),
			p.objective.PrimaryResource,
		))
		for r := 0; r < height; r++ {
			for c := 0; c < width; c++ {
				if state.grid[r][c] == nil {
					state.addBuilding(nil, baseBuilding, r, c)
				}
			}
		}
	} else {
		addLog("Phase 1: No eligible 1x1 base building found")
	}
	state.stabilizeAll(nil)

	addLog(fmt.Sprintf("  Base score: %s", formatScore(state.score())))
	addLog("Phase 2: Marginal upgrades (1x1 swaps + 2x2 promotions)")

	pass := 0
	improved := true
	for improved && pass < 120 {
		improved = false
		pass++

		currentMetrics := state.metrics
		for _, key := range state.sorted1x1Anchors() {
			currentType, ok := state.anchors[key]
			if !ok {
				continue
			}
			bestType := ""
			bestMetrics := currentMetrics
			for _, nextType := range types1x1 {
				if nextType == currentType || !state.canReplaceAnchorWith(key, nextType) {
					continue
				}
				metrics, ok := state.trialReplaceOne(key, nextType)
				if ok && compareMetrics(metrics, bestMetrics) > 0 {
					bestMetrics = metrics
					bestType = nextType
				}
			}
			if bestType != "" && state.commitReplaceOne(key, bestType) {
				improved = true
				currentMetrics = state.metrics
			}
		}

		currentMetrics = state.metrics
		for _, buildingType := range bigTypes {
			fp := getFootprint(p, buildingType)
			for r := 0; r <= height-fp.H; r++ {
				for c := 0; c <= width-fp.W; c++ {
					footprintAnchors := make([]int, 0, fp.W*fp.H)
					canReplace := true
					for dr := 0; dr < fp.H && canReplace; dr++ {
						for dc := 0; dc < fp.W && canReplace; dc++ {
							cell := state.grid[r+dr][c+dc]
							if cell == nil {
								continue
							}
							if cell.Type == "road" {
								canReplace = false
								continue
							}
							key := anchorKey(cell.Anchor[0], cell.Anchor[1])
							if cell.Anchor != [2]int{r + dr, c + dc} {
								canReplace = false
								continue
							}
							if getFootprint(p, cell.Type) != (Footprint{W: 1, H: 1}) {
								canReplace = false
								continue
							}
							footprintAnchors = append(footprintAnchors, key)
						}
					}
					if !canReplace {
						continue
					}
					if !state.isActive(buildingType, r, c) || !state.meetsRequirements(buildingType, r, c) {
						continue
					}
					metrics, ok := state.trialPromote(buildingType, r, c, footprintAnchors)
					if ok && compareMetrics(metrics, currentMetrics) > 0 && state.commitPromote(buildingType, r, c, footprintAnchors) {
						improved = true
						currentMetrics = state.metrics
					}
				}
			}
		}

		if state.fillEmptyPlacements(allTypes) > 0 {
			improved = true
		}
		if pass%3 == 0 {
			addLog(fmt.Sprintf("  Pass %d: %s", pass, formatScore(state.score())))
		}
	}

	addLog(fmt.Sprintf("  Converged after %d passes -> %s", pass, formatScore(state.score())))
	addLog("Phase 3: Pairwise swaps")

	swapCount := 0
	swapRound := 0
	swapImproved := true
	for swapImproved && swapRound < 6 {
		swapImproved = false
		swapRound++
		currentMetrics := state.metrics
		keys := state.sorted1x1Anchors()
		for i, keyA := range keys {
			typeA, ok := state.anchors[keyA]
			if !ok {
				continue
			}
			r1, c1 := decodeAnchor(keyA)
			searchRadius := minInt(p.maxRadius, 8)
			for j := i + 1; j < len(keys); j++ {
				keyB := keys[j]
				typeB, ok := state.anchors[keyB]
				if !ok || typeB == typeA {
					continue
				}
				r2, c2 := decodeAnchor(keyB)
				if maxInt(absInt(r2-r1), absInt(c2-c1)) > searchRadius {
					if r2 > r1+searchRadius {
						break
					}
					continue
				}
				metrics, ok := state.trialSwap(keyA, keyB)
				if ok && compareMetrics(metrics, currentMetrics) > 0 && state.commitSwap(keyA, keyB) {
					swapImproved = true
					swapCount++
					currentMetrics = state.metrics
				}
			}
		}
	}

	addLog(fmt.Sprintf("  %d swaps -> %s", swapCount, formatScore(state.score())))
	addLog("Phase 4: Final cleanup")

	finalReplacements := 0
	currentMetrics := state.metrics
	for _, key := range state.sorted1x1Anchors() {
		currentType, ok := state.anchors[key]
		if !ok {
			continue
		}
		bestType := ""
		bestMetrics := currentMetrics
		for _, nextType := range types1x1 {
			if nextType == currentType || !state.canReplaceAnchorWith(key, nextType) {
				continue
			}
			metrics, ok := state.trialReplaceOne(key, nextType)
			if ok && compareMetrics(metrics, bestMetrics) > 0 {
				bestType = nextType
				bestMetrics = metrics
			}
		}
		if bestType != "" && state.commitReplaceOne(key, bestType) {
			finalReplacements++
			currentMetrics = state.metrics
		}
	}

	refilled := state.fillEmptyPlacements(allTypes)
	saturated := state.fillPositiveNetPlacements(allTypes)
	state.stabilizeAll(nil)
	addLog(fmt.Sprintf("  %d final replacements, %d refills, %d saturations -> %s", finalReplacements, refilled, saturated, formatScore(state.score())))
	addLog("Done")

	stats, counts, buildingStates := buildResultMetadata(state.grid, p, width, height)

	return Result{
		Grid:           cloneGrid(state.grid),
		Log:            append([]string(nil), logLines...),
		Score:          state.score(),
		Stats:          stats,
		Counts:         counts,
		BuildingStates: buildingStates,
	}, nil
}

func Run(width, height int, defs BuildingDefs) (Result, error) {
	if width < 1 || height < 1 {
		return Result{}, fmt.Errorf("width and height must be at least 1")
	}
	normalized, err := normalizeDefs(defs)
	if err != nil {
		return Result{}, err
	}

	candidates := buildStrategyCandidates(normalized)
	type candidateResult struct {
		index  int
		result Result
		err    error
	}
	results := make([]candidateResult, len(candidates))
	workerCount := runtime.GOMAXPROCS(0)
	if workerCount < 1 {
		workerCount = 1
	}
	if workerCount > len(candidates) {
		workerCount = len(candidates)
	}
	if workerCount <= 1 {
		for index, candidate := range candidates {
			baseCandidates := buildBaseCandidates(candidate.defs)
			bestLabel := ""
			haveBestForStrategy := false
			var bestResult Result
			for _, base := range baseCandidates {
				result, err := runSingle(width, height, base.defs, base.baseBuilding)
				if err != nil {
					results[index] = candidateResult{index: index, err: err}
					haveBestForStrategy = false
					break
				}
				label := joinCandidateLabels(candidate.label, base.label)
				if !haveBestForStrategy || compareResults(result, bestResult) > 0 || (compareResults(result, bestResult) == 0 && label < bestLabel) {
					bestResult = result
					bestLabel = label
					haveBestForStrategy = true
				}
			}
			if haveBestForStrategy {
				if bestLabel != "" {
					bestResult.Log = append([]string{fmt.Sprintf("Strategy: %s", bestLabel)}, bestResult.Log...)
				}
				results[index] = candidateResult{index: index, result: bestResult}
			}
		}
	} else {
		jobs := make(chan int, len(candidates))
		var wg sync.WaitGroup
		for worker := 0; worker < workerCount; worker++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for index := range jobs {
					candidate := candidates[index]
					baseCandidates := buildBaseCandidates(candidate.defs)
					bestLabel := ""
					haveBestForStrategy := false
					var bestResult Result
					for _, base := range baseCandidates {
						result, err := runSingle(width, height, base.defs, base.baseBuilding)
						if err != nil {
							results[index] = candidateResult{index: index, err: err}
							haveBestForStrategy = false
							break
						}
						label := joinCandidateLabels(candidate.label, base.label)
						if !haveBestForStrategy || compareResults(result, bestResult) > 0 || (compareResults(result, bestResult) == 0 && label < bestLabel) {
							bestResult = result
							bestLabel = label
							haveBestForStrategy = true
						}
					}
					if haveBestForStrategy {
						if bestLabel != "" {
							bestResult.Log = append([]string{fmt.Sprintf("Strategy: %s", bestLabel)}, bestResult.Log...)
						}
						results[index] = candidateResult{index: index, result: bestResult}
					}
				}
			}()
		}
		for index := range candidates {
			jobs <- index
		}
		close(jobs)
		wg.Wait()
	}

	var best Result
	bestLabel := ""
	haveBest := false
	for index, candidate := range candidates {
		candidateResult := results[index]
		if candidateResult.err != nil {
			if candidate.label == "" {
				return Result{}, candidateResult.err
			}
			continue
		}
		if !haveBest || compareResults(candidateResult.result, best) > 0 || (compareResults(candidateResult.result, best) == 0 && candidate.label < bestLabel) {
			best = candidateResult.result
			bestLabel = candidate.label
			haveBest = true
		}
	}
	if !haveBest {
		return Result{}, fmt.Errorf("no viable optimization strategy")
	}
	return best, nil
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
