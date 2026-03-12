import { useState } from "react";
import { Btn, Panel } from "../components";
import {
	formatDefsExport,
	normalizeDefsInput,
	validateDefs,
} from "../config";
import type { BuildingDefs } from "../types";
import * as styles from "./ImportExport.css";

type ImportExportProps = {
	defs: BuildingDefs;
	onImport: (defs: BuildingDefs) => void;
};

export function ImportExport({ defs, onImport }: ImportExportProps) {
	const [importJson, setImportJson] = useState("");
	const [importError, setImportError] = useState<string | null>(null);
	const [importMessage, setImportMessage] = useState<string | null>(null);
	const [exportMessage, setExportMessage] = useState<string | null>(null);

	async function handleExportDefs() {
		const payload = formatDefsExport(defs);
		setImportJson(payload);
		try {
			await navigator.clipboard.writeText(payload);
			setExportMessage("Definitions copied to clipboard.");
		} catch {
			setExportMessage(
				"Definitions prepared below. Clipboard copy was unavailable.",
			);
		}
	}

	function handleImportDefs() {
		try {
			const parsed = JSON.parse(importJson) as unknown;
			const normalized = normalizeDefsInput(parsed);
			if (!normalized) {
				throw new Error(
					"Imported JSON must be an object or { buildings } object.",
				);
			}
			const issues = validateDefs(normalized);
			if (issues.length > 0) {
				throw new Error(
					issues[0]?.message ?? "Imported definitions are invalid.",
				);
			}
			onImport(normalized);
			setImportError(null);
			setImportMessage(`Imported ${Object.keys(normalized).length} buildings.`);
		} catch (error) {
			setImportError(
				error instanceof Error
					? error.message
					: "Failed to import definitions.",
			);
			setImportMessage(null);
		}
	}

	return (
		<Panel title="Import / Export">
			<div className={styles.actionsRow}>
				<Btn onClick={() => void handleExportDefs()} bg="#374151">
					Export defs
				</Btn>
				<Btn onClick={handleImportDefs} bg="#1f6f4a">
					Import defs
				</Btn>
			</div>
			{exportMessage && (
				<div className={styles.infoText}>{exportMessage}</div>
			)}
			{importMessage && (
				<div className={styles.infoText}>{importMessage}</div>
			)}
			{importError && (
				<div className={styles.errorText}>{importError}</div>
			)}
			<label className={styles.fieldLabel}>
				Definitions JSON
				<textarea
					value={importJson}
					onChange={(event) => {
						setImportJson(event.target.value);
						setImportError(null);
						setImportMessage(null);
					}}
					className={styles.textarea}
					placeholder='Paste defs JSON or {"buildings": {...}}'
				/>
			</label>
		</Panel>
	);
}
