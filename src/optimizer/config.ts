import type { BuildingDef, BuildingDefs } from "./types";

const MARK_EMOJI_FALLBACKS = ["🏠", "🌾", "🏭", "🌲", "🧱", "⚙️", "🚜", "🪵"];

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
