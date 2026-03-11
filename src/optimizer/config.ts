import type {
	BuildingDef,
	BuildingDefs,
	BuildingRequirement,
	ResourceMap,
} from "./types";

const MARK_EMOJI_FALLBACKS = ["🏠", "🌾", "🏭", "🌲", "🧱", "⚙️", "🚜", "🪵"];
const VALID_REQUIREMENT_TYPES = new Set(["count", "environment"]);
const VALID_OPERATORS = new Set(["=", "==", ">=", "<=", ">", "<"]);

export type ValidationIssue = {
	path: string;
	message: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function sanitizeBuildingDef(defValue: unknown): BuildingDef | null {
	if (!isRecord(defValue)) return null;
	const nextDef = { ...defValue } as BuildingDef;
	if (isRecord(nextDef.constraints)) {
		const constraints = { ...nextDef.constraints };
		delete constraints.buildable_in;
		nextDef.constraints = constraints;
	}
	if (isRecord(nextDef.appearance)) {
		nextDef.appearance = { ...nextDef.appearance };
	}
	return nextDef;
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function validateNumericMap(
	label: string,
	mapValue: unknown,
	issues: ValidationIssue[],
	path: string,
) {
	if (mapValue == null) return;
	if (!isRecord(mapValue)) {
		issues.push({ path, message: `${label} must be an object.` });
		return;
	}
	for (const [key, value] of Object.entries(mapValue)) {
		if (!key.trim()) {
			issues.push({ path, message: `${label} keys must not be empty.` });
			continue;
		}
		if (!isFiniteNumber(value)) {
			issues.push({
				path: `${path}.${key}`,
				message: `${label} values must be finite numbers.`,
			});
		}
	}
}

function validateRequirement(
	req: unknown,
	index: number,
	availableKeys: Set<string>,
	issues: ValidationIssue[],
) {
	const path = `requirements[${index}]`;
	if (!isRecord(req)) {
		issues.push({ path, message: "Requirement must be an object." });
		return;
	}
	const next = req as Partial<BuildingRequirement>;
	if (!next.type || !VALID_REQUIREMENT_TYPES.has(next.type)) {
		issues.push({ path: `${path}.type`, message: "Invalid requirement type." });
	}
	if (typeof next.target !== "string" || !next.target.trim()) {
		issues.push({
			path: `${path}.target`,
			message: "Requirement target must not be empty.",
		});
	} else if (next.type === "count" && !availableKeys.has(next.target)) {
		issues.push({
			path: `${path}.target`,
			message: `Unknown building target "${next.target}".`,
		});
	}
	if (!Number.isInteger(next.radius) || (next.radius ?? -1) < 0) {
		issues.push({
			path: `${path}.radius`,
			message: "Requirement radius must be a non-negative integer.",
		});
	}
	if (
		typeof next.operator !== "string" ||
		!VALID_OPERATORS.has(next.operator)
	) {
		issues.push({
			path: `${path}.operator`,
			message: "Invalid requirement operator.",
		});
	}
	if (!Number.isInteger(next.value)) {
		issues.push({
			path: `${path}.value`,
			message: "Requirement value must be an integer.",
		});
	}
}

function sortValue(value: unknown): unknown {
	if (Array.isArray(value)) {
		return value.map(sortValue);
	}
	if (!isRecord(value)) {
		return value;
	}
	return Object.fromEntries(
		Object.entries(value)
			.sort(([left], [right]) => left.localeCompare(right))
			.map(([key, entryValue]) => [key, sortValue(entryValue)]),
	);
}

export function normalizeDefsInput(value: unknown): BuildingDefs | null {
	if (!isRecord(value)) return null;
	const raw = "buildings" in value ? value.buildings : value;
	if (!isRecord(raw)) return null;
	const sanitized: BuildingDefs = {};
	for (const [key, defValue] of Object.entries(raw)) {
		const nextDef = sanitizeBuildingDef(defValue);
		if (!nextDef) return null;
		sanitized[key] = nextDef;
	}
	return sanitized;
}

export function validateBuildingDef(
	key: string,
	def: BuildingDef,
	availableKeys: Iterable<string>,
): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	if (!key.trim()) {
		issues.push({ path: "key", message: "Building key must not be empty." });
	}
	const keys = new Set(availableKeys);
	if (def.footprint != null) {
		const { w, h } = def.footprint;
		if (!Number.isInteger(w) || w <= 0) {
			issues.push({
				path: "footprint.w",
				message: "Footprint width must be a positive integer.",
			});
		}
		if (!Number.isInteger(h) || h <= 0) {
			issues.push({
				path: "footprint.h",
				message: "Footprint height must be a positive integer.",
			});
		}
	}
	validateNumericMap("Production", def.production, issues, "production");
	validateNumericMap("Consumption", def.consumption, issues, "consumption");
	validateNumericMap("Storage", def.storage, issues, "storage");

	if (def.constraints?.road_distance_max != null) {
		if (
			!Number.isInteger(def.constraints.road_distance_max) ||
			def.constraints.road_distance_max < 0
		) {
			issues.push({
				path: "constraints.road_distance_max",
				message: "Road distance max must be a non-negative integer.",
			});
		}
	}
	if (def.residents != null && !Number.isInteger(def.residents)) {
		issues.push({
			path: "residents",
			message: "Residents must be an integer.",
		});
	}
	if (def.happiness != null && !Number.isInteger(def.happiness)) {
		issues.push({
			path: "happiness",
			message: "Happiness must be an integer.",
		});
	}
	if (def.requirements != null && !Array.isArray(def.requirements)) {
		issues.push({
			path: "requirements",
			message: "Requirements must be an array.",
		});
	} else {
		for (const [index, req] of (def.requirements ?? []).entries()) {
			validateRequirement(req, index, keys, issues);
		}
	}
	if (def.appearance != null) {
		if (
			def.appearance.color != null &&
			typeof def.appearance.color !== "string"
		) {
			issues.push({
				path: "appearance.color",
				message: "Appearance color must be a string.",
			});
		}
		if (
			def.appearance.mark != null &&
			typeof def.appearance.mark !== "string"
		) {
			issues.push({
				path: "appearance.mark",
				message: "Appearance mark must be a string.",
			});
		}
	}

	return issues;
}

export function validateDefs(defs: BuildingDefs): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const keys = Object.keys(defs);
	for (const key of keys) {
		if (!key.trim()) {
			issues.push({ path: key, message: "Building keys must not be empty." });
			continue;
		}
		const def = defs[key];
		const buildingIssues = validateBuildingDef(key, def, keys);
		for (const issue of buildingIssues) {
			issues.push({
				path: `${key}.${issue.path}`,
				message: issue.message,
			});
		}
	}
	return issues;
}

export function serializeDefs(defs: BuildingDefs) {
	return JSON.stringify(sortValue(defs));
}

export function formatDefsExport(defs: BuildingDefs) {
	return JSON.stringify({ buildings: sortValue(defs) }, null, 2);
}

function hashString(value: string) {
	let hash = 0;
	for (let index = 0; index < value.length; index++) {
		hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
	}
	return hash;
}

export function getFallbackColor(type: string) {
	const hash = hashString(type);
	const hue = hash % 360;
	const saturation = 55 + (hash % 18);
	const lightness = 42 + ((hash >> 3) % 14);
	return `hsl(${hue}deg ${saturation}% ${lightness}%)`;
}

export function getFallbackMark(type: string) {
	const initials = type
		.split(/[^a-z0-9]+/i)
		.map((part) => part.replace(/[^a-z0-9]/gi, "").trim())
		.filter(Boolean)
		.map((part) => part[0]?.toUpperCase() ?? "")
		.join("")
		.slice(0, 2);
	if (initials) return initials;
	return MARK_EMOJI_FALLBACKS[hashString(type) % MARK_EMOJI_FALLBACKS.length];
}

export function resolveBuildingAppearance(defs: BuildingDefs, type: string) {
	if (type === "road") {
		return { color: "#2d3340", mark: "·" };
	}
	const def = defs[type];
	return {
		color: def?.appearance?.color?.trim() || getFallbackColor(type),
		mark: def?.appearance?.mark?.trim() || getFallbackMark(type),
	};
}

export function cloneBuildingDef(def: BuildingDef): BuildingDef {
	return JSON.parse(JSON.stringify(def)) as BuildingDef;
}

export function cloneResourceMap(map?: ResourceMap): ResourceMap {
	return JSON.parse(JSON.stringify(map ?? {})) as ResourceMap;
}

export function createEmptyBuildingDef(): BuildingDef {
	return {
		production: {},
		consumption: {},
		storage: {},
		requirements: [],
		appearance: {},
	};
}

export function createUniqueBuildingKey(
	defs: BuildingDefs,
	baseKey = "new_building",
) {
	if (!Object.hasOwn(defs, baseKey)) return baseKey;
	let index = 2;
	for (;;) {
		const candidate = `${baseKey}_${index}`;
		if (!Object.hasOwn(defs, candidate)) return candidate;
		index++;
	}
}
