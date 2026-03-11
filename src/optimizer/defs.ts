import type { BuildingDefs } from "./types";

const DEFAULT_DEFS: BuildingDefs = {
	farm: {
		production: { food: 14 },
		consumption: { work: 5 },
		constraints: { road_distance_max: 5 },
		appearance: { color: "#d4a017", mark: "🌾" },
	},
	farm_house: {
		production: { food: 100 },
		storage: { food: 200 },
		constraints: { road_distance_max: 3 },
		requirements: [
			{
				type: "count",
				target: "farm_house",
				radius: 5,
				operator: "=",
				value: 0,
			},
			{ type: "count", target: "farm", radius: 3, operator: ">=", value: 12 },
		],
		appearance: { color: "#e07b30", mark: "🏠" },
	},
	tenant_farmer: {
		production: { food: 75 },
		storage: { food: 50 },
		residents: 10,
		happiness: 1,
		requirements: [
			{
				type: "count",
				target: "tenant_farmer",
				radius: 1,
				operator: "<=",
				value: 5,
			},
			{ type: "count", target: "farm", radius: 1, operator: ">=", value: 3 },
		],
		appearance: { color: "#a0522d", mark: "TF" },
	},
	landlord_house: {
		footprint: { w: 2, h: 2 },
		production: { food: 300 },
		storage: { food: 200 },
		consumption: { work: 100 },
		residents: 10,
		happiness: 11,
		requirements: [
			{
				type: "count",
				target: "landlord_house",
				radius: 8,
				operator: "=",
				value: 0,
			},
			{
				type: "count",
				target: "tenant_farmer",
				radius: 5,
				operator: ">=",
				value: 4,
			},
		],
		appearance: { color: "#c0392b", mark: "🏛️" },
	},
	orchard: {
		production: { food: 32 },
		consumption: { work: 5, skilled_work: 7 },
		constraints: { road_distance_max: 5 },
		requirements: [
			{
				type: "environment",
				target: "pollution",
				radius: 6,
				operator: "=",
				value: 0,
			},
			{
				type: "count",
				target: "farm_house",
				radius: 6,
				operator: ">=",
				value: 1,
			},
		],
		appearance: { color: "#27ae60", mark: "🍎" },
	},
	grain_silo: {
		footprint: { w: 2, h: 2 },
		production: { food: 200 },
		storage: { food: 200 },
		constraints: { road_distance_max: 3 },
		requirements: [
			{
				type: "count",
				target: "grain_silo",
				radius: 6,
				operator: "=",
				value: 0,
			},
			{
				type: "count",
				target: "modern_grain_silo",
				radius: 6,
				operator: "=",
				value: 0,
			},
			{
				type: "count",
				target: "farm_house",
				radius: 6,
				operator: ">=",
				value: 2,
			},
		],
		appearance: { color: "#7f8c8d", mark: "GS" },
	},
	fruit_processor: {
		footprint: { w: 2, h: 2 },
		production: { food: 1800 },
		consumption: {
			work: 100,
			skilled_work: 100,
			high_skilled_work: 200,
			energy: 100,
			science: 1,
		},
		constraints: { road_distance_max: 3 },
		requirements: [
			{
				type: "count",
				target: "orchard",
				radius: 6,
				operator: ">=",
				value: 50,
			},
			{
				type: "count",
				target: "fruit_processor",
				radius: 6,
				operator: "=",
				value: 0,
			},
		],
		appearance: { color: "#8e44ad", mark: "🏭" },
	},
};

export default DEFAULT_DEFS;
