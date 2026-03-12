export type ResourceMap = Record<string, number>;

export type Footprint = {
	w: number;
	h: number;
};

export type CountRequirement = {
	type: "count";
	target: string;
	radius: number;
	operator: "=" | "==" | ">=" | "<=" | ">" | "<";
	value: number;
};

export type EnvironmentRequirement = {
	type: "environment";
	target: string;
	radius: number;
	operator: "=" | "==" | ">=" | "<=" | ">" | "<";
	value: number;
};

export type BuildingRequirement = CountRequirement | EnvironmentRequirement;

export type BuildingConstraints = {
	road_distance_max?: number;
	buildable_in?: unknown;
};

export type BuildingAppearance = {
	color?: string;
	mark?: string;
};

export type BuildingDef = {
	footprint?: Footprint;
	production?: ResourceMap;
	consumption?: ResourceMap;
	storage?: ResourceMap;
	constraints?: BuildingConstraints;
	requirements?: BuildingRequirement[];
	residents?: number;
	happiness?: number;
	appearance?: BuildingAppearance;
};

export type BuildingDefs = Record<string, BuildingDef>;

export type GridCell = {
	type: string;
	anchor: [number, number];
};

export type Grid = Array<Array<GridCell | null>>;

export type Stats = {
	production: ResourceMap;
	consumption: ResourceMap;
	storage: ResourceMap;
	residents: number;
	happiness: number;
	active: number;
	inactive: number;
	tiles: number;
	roadTiles: number;
};

export type BuildingCount = {
	type: string;
	count: number;
	active: number;
};

export type BuildingState = {
	type: string;
	anchor: [number, number];
	footprint: Footprint;
	active: boolean;
};

export type ResourceSummary = {
	key: string;
	prod: number;
	cons: number;
	net: number;
};

export type OptimizerResult = {
	grid: Grid;
	log: string[];
	score: number;
	stats: Stats;
	counts: BuildingCount[];
	buildingStates: BuildingState[];
};

export type HoveredCell =
	| {
			r: number;
			c: number;
			type: string;
			anchor: [number, number];
	  }
	| {
			r: number;
			c: number;
			type: null;
	  };

export type {
	DraftEvaluation,
	EditorDraft,
	RequirementDraft,
} from "./utils/editor";
