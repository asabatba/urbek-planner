import { validateBuildingDef } from "../config";
import type {
	BuildingDef,
	BuildingDefs,
	BuildingRequirement,
	ResourceMap,
} from "../types";

export type RequirementDraft = {
	type: "count" | "environment";
	target: string;
	radius: string;
	operator: "=" | "==" | ">=" | "<=" | ">" | "<";
	value: string;
};

export type EditorDraft = {
	key: string;
	footprintW: string;
	footprintH: string;
	productionText: string;
	consumptionText: string;
	storageText: string;
	roadDistanceMax: string;
	residents: string;
	happiness: string;
	color: string;
	mark: string;
	requirements: RequirementDraft[];
};

export type DraftEvaluation = {
	normalizedKey: string;
	def: BuildingDef;
	issues: string[];
};

export const requirementOperators: RequirementDraft["operator"][] = [
	"=",
	"==",
	">=",
	"<=",
	">",
	"<",
];

export function formatBuildingDraft(def: BuildingDef) {
	return JSON.stringify(def, null, 2);
}

export function formatMapText(map?: ResourceMap) {
	if (!map || Object.keys(map).length === 0) {
		return "";
	}
	return Object.entries(map)
		.sort(([left], [right]) => left.localeCompare(right))
		.map(([key, value]) => `${key}: ${value}`)
		.join("\n");
}

export function createRequirementDraft(
	req: BuildingRequirement,
): RequirementDraft {
	return {
		type: req.type,
		target: req.target,
		radius: String(req.radius),
		operator: req.operator,
		value: String(req.value),
	};
}

export function createEditorDraft(key: string, def: BuildingDef): EditorDraft {
	return {
		key,
		footprintW: def.footprint?.w != null ? String(def.footprint.w) : "",
		footprintH: def.footprint?.h != null ? String(def.footprint.h) : "",
		productionText: formatMapText(def.production),
		consumptionText: formatMapText(def.consumption),
		storageText: formatMapText(def.storage),
		roadDistanceMax:
			def.constraints?.road_distance_max != null
				? String(def.constraints.road_distance_max)
				: "",
		residents: def.residents != null ? String(def.residents) : "",
		happiness: def.happiness != null ? String(def.happiness) : "",
		color: def.appearance?.color ?? "",
		mark: def.appearance?.mark ?? "",
		requirements: (def.requirements ?? []).map(createRequirementDraft),
	};
}

export function parseIntegerField(
	label: string,
	value: string,
	options?: { allowEmpty?: boolean; min?: number },
) {
	const trimmed = value.trim();
	if (!trimmed) {
		if (options?.allowEmpty) {
			return { value: undefined, issue: null as string | null };
		}
		return { value: undefined, issue: `${label} is required.` };
	}
	const parsed = Number(trimmed);
	if (!Number.isInteger(parsed)) {
		return { value: undefined, issue: `${label} must be an integer.` };
	}
	if (options?.min != null && parsed < options.min) {
		return {
			value: undefined,
			issue: `${label} must be at least ${options.min}.`,
		};
	}
	return { value: parsed, issue: null as string | null };
}

export function parseMapText(label: string, text: string) {
	const trimmed = text.trim();
	const out: ResourceMap = {};
	if (!trimmed) {
		return { map: out, issue: null as string | null };
	}
	for (const rawLine of trimmed.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line) {
			continue;
		}
		const separator = line.indexOf(":");
		if (separator === -1) {
			return {
				map: out,
				issue: `${label} lines must use "resource: value".`,
			};
		}
		const key = line.slice(0, separator).trim();
		const valueText = line.slice(separator + 1).trim();
		if (!key) {
			return { map: out, issue: `${label} keys must not be empty.` };
		}
		const value = Number(valueText);
		if (!Number.isFinite(value)) {
			return {
				map: out,
				issue: `${label} value for "${key}" must be numeric.`,
			};
		}
		out[key] = value;
	}
	return { map: out, issue: null as string | null };
}

export function normalizeKeyInput(value: string) {
	return value.trim().replace(/\s+/g, "_");
}

export function buildDraftEvaluation(
	draft: EditorDraft | null,
	defs: BuildingDefs,
	selectedType: string | null,
): DraftEvaluation | null {
	if (!draft) {
		return null;
	}
	const normalizedKey = normalizeKeyInput(draft.key);
	const issues: string[] = [];
	const nextDef: BuildingDef = {};

	const footprintW = parseIntegerField("Footprint width", draft.footprintW, {
		allowEmpty: true,
		min: 1,
	});
	const footprintH = parseIntegerField("Footprint height", draft.footprintH, {
		allowEmpty: true,
		min: 1,
	});
	if (footprintW.issue) issues.push(footprintW.issue);
	if (footprintH.issue) issues.push(footprintH.issue);
	if (!!draft.footprintW.trim() !== !!draft.footprintH.trim()) {
		issues.push(
			"Footprint width and height must both be set or both be blank.",
		);
	}
	if (footprintW.value != null && footprintH.value != null) {
		nextDef.footprint = { w: footprintW.value, h: footprintH.value };
	}

	const production = parseMapText("Production", draft.productionText);
	const consumption = parseMapText("Consumption", draft.consumptionText);
	const storage = parseMapText("Storage", draft.storageText);
	for (const issue of [production.issue, consumption.issue, storage.issue]) {
		if (issue) issues.push(issue);
	}
	if (Object.keys(production.map).length > 0)
		nextDef.production = production.map;
	if (Object.keys(consumption.map).length > 0)
		nextDef.consumption = consumption.map;
	if (Object.keys(storage.map).length > 0) nextDef.storage = storage.map;

	const roadDistance = parseIntegerField(
		"Road distance max",
		draft.roadDistanceMax,
		{ allowEmpty: true, min: 0 },
	);
	if (roadDistance.issue) issues.push(roadDistance.issue);
	if (roadDistance.value != null) {
		nextDef.constraints = { road_distance_max: roadDistance.value };
	}

	const residents = parseIntegerField("Residents", draft.residents, {
		allowEmpty: true,
	});
	const happiness = parseIntegerField("Happiness", draft.happiness, {
		allowEmpty: true,
	});
	if (residents.issue) issues.push(residents.issue);
	if (happiness.issue) issues.push(happiness.issue);
	if (residents.value != null) nextDef.residents = residents.value;
	if (happiness.value != null) nextDef.happiness = happiness.value;

	if (draft.color.trim() || draft.mark.trim()) {
		nextDef.appearance = {};
		if (draft.color.trim()) nextDef.appearance.color = draft.color.trim();
		if (draft.mark.trim()) nextDef.appearance.mark = draft.mark.trim();
	}

	const requirements: BuildingRequirement[] = [];
	for (const [index, req] of draft.requirements.entries()) {
		const target = req.target.trim();
		const radius = parseIntegerField(
			`Requirement ${index + 1} radius`,
			req.radius,
			{ allowEmpty: false, min: 0 },
		);
		const value = parseIntegerField(
			`Requirement ${index + 1} value`,
			req.value,
			{
				allowEmpty: false,
			},
		);
		if (!target)
			issues.push(`Requirement ${index + 1} target must not be empty.`);
		if (radius.issue) issues.push(radius.issue);
		if (value.issue) issues.push(value.issue);
		if (target && radius.value != null && value.value != null) {
			requirements.push({
				type: req.type,
				target,
				radius: radius.value,
				operator: req.operator,
				value: value.value,
			});
		}
	}
	if (requirements.length > 0) nextDef.requirements = requirements;

	if (!normalizedKey) issues.push("Building key must not be empty.");
	if (
		selectedType &&
		normalizedKey &&
		normalizedKey !== selectedType &&
		Object.hasOwn(defs, normalizedKey)
	) {
		issues.push(`A building named "${normalizedKey}" already exists.`);
	}

	const availableKeys = Object.keys(defs).map((key) =>
		key === selectedType ? normalizedKey : key,
	);
	for (const issue of validateBuildingDef(
		normalizedKey,
		nextDef,
		availableKeys,
	)) {
		issues.push(issue.message);
	}

	return {
		normalizedKey,
		def: nextDef,
		issues: Array.from(new Set(issues)),
	};
}
