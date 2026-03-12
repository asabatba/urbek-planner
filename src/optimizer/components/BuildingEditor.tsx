import { useEffect, useMemo, useState } from "react";
import { Btn, Panel } from "../components";
import {
	cloneBuildingDef,
	normalizeDefsInput,
	resolveBuildingAppearance,
} from "../config";
import { assignInlineVars } from "../inline-vars";
import type { BuildingDef, BuildingDefs } from "../types";
import type { EditorDraft, RequirementDraft } from "../utils/editor";
import {
	buildDraftEvaluation,
	createEditorDraft,
	formatBuildingDraft,
	requirementOperators,
} from "../utils/editor";
import * as styles from "./BuildingEditor.css";

type BuildingEditorProps = {
	selectedType: string | null;
	defs: BuildingDefs;
	onSave: (prevKey: string, nextKey: string, def: BuildingDef) => void;
	onDelete: (key: string) => void;
	onDuplicate: (key: string) => void;
};

export function BuildingEditor({
	selectedType,
	defs,
	onSave,
	onDelete,
	onDuplicate,
}: BuildingEditorProps) {
	const [editorDraft, setEditorDraft] = useState<EditorDraft | null>(
		selectedType ? createEditorDraft(selectedType, defs[selectedType]) : null,
	);
	const [editorJson, setEditorJson] = useState(
		selectedType ? formatBuildingDraft(defs[selectedType]) : "",
	);
	const [editorJsonError, setEditorJsonError] = useState<string | null>(null);
	const [editorMessage, setEditorMessage] = useState<string | null>(null);

	useEffect(() => {
		if (!selectedType || !Object.hasOwn(defs, selectedType)) {
			setEditorDraft(null);
			setEditorJson("");
			setEditorJsonError(null);
			setEditorMessage(null);
			return;
		}
		setEditorDraft(createEditorDraft(selectedType, defs[selectedType]));
		setEditorJson(formatBuildingDraft(defs[selectedType]));
		setEditorJsonError(null);
		setEditorMessage(null);
	}, [defs, selectedType]);

	const editorEvaluation = useMemo(
		() => buildDraftEvaluation(editorDraft, defs, selectedType),
		[defs, editorDraft, selectedType],
	);

	const selectedAppearance =
		editorEvaluation && editorEvaluation.normalizedKey
			? resolveBuildingAppearance(
					{ ...defs, [editorEvaluation.normalizedKey]: editorEvaluation.def },
					editorEvaluation.normalizedKey,
				)
			: selectedType
				? resolveBuildingAppearance(defs, selectedType)
				: null;

	const selectedTypeLabel = (editorDraft?.key || selectedType || "").replace(
		/_/g,
		" ",
	);

	function updateDraft(nextDraft: EditorDraft) {
		setEditorDraft(nextDraft);
		const nextEvaluation = buildDraftEvaluation(nextDraft, defs, selectedType);
		if (nextEvaluation) {
			setEditorJson(formatBuildingDraft(nextEvaluation.def));
			setEditorJsonError(null);
		}
		setEditorMessage(null);
	}

	function updateDraftField<K extends keyof EditorDraft>(
		key: K,
		value: EditorDraft[K],
	) {
		if (!editorDraft) {
			return;
		}
		updateDraft({ ...editorDraft, [key]: value });
	}

	function updateRequirement(
		index: number,
		key: keyof RequirementDraft,
		value: RequirementDraft[keyof RequirementDraft],
	) {
		if (!editorDraft) {
			return;
		}
		updateDraft({
			...editorDraft,
			requirements: editorDraft.requirements.map((current, currentIndex) =>
				currentIndex === index ? { ...current, [key]: value } : current,
			),
		});
	}

	function addRequirement() {
		if (!editorDraft) {
			return;
		}
		updateDraft({
			...editorDraft,
			requirements: [
				...editorDraft.requirements,
				{
					type: "count",
					target: "",
					radius: "0",
					operator: ">=",
					value: "1",
				},
			],
		});
	}

	function removeRequirement(index: number) {
		if (!editorDraft) {
			return;
		}
		updateDraft({
			...editorDraft,
			requirements: editorDraft.requirements.filter(
				(_, currentIndex) => currentIndex !== index,
			),
		});
	}

	function handleEditorJsonChange(value: string) {
		setEditorJson(value);
		if (!editorDraft) {
			return;
		}
		try {
			const parsed = JSON.parse(value) as unknown;
			const normalized = normalizeDefsInput({ draft: parsed });
			if (!normalized) {
				throw new Error("Building JSON must be an object.");
			}
			setEditorDraft(createEditorDraft(editorDraft.key, normalized.draft));
			setEditorJsonError(null);
			setEditorMessage(null);
		} catch (error) {
			setEditorJsonError(
				error instanceof Error ? error.message : "Invalid building JSON.",
			);
		}
	}

	function handleApplyDraft() {
		if (!selectedType || !editorEvaluation) {
			return;
		}
		if (editorJsonError || editorEvaluation.issues.length > 0) {
			setEditorMessage(
				editorEvaluation.issues[0] ??
					editorJsonError ??
					"Resolve editor validation errors before applying.",
			);
			return;
		}
		onSave(
			selectedType,
			editorEvaluation.normalizedKey,
			cloneBuildingDef(editorEvaluation.def),
		);
		setEditorMessage("Draft applied.");
	}

	function handleResetDraft() {
		if (!selectedType || !Object.hasOwn(defs, selectedType)) {
			return;
		}
		setEditorDraft(createEditorDraft(selectedType, defs[selectedType]));
		setEditorJson(formatBuildingDraft(defs[selectedType]));
		setEditorJsonError(null);
		setEditorMessage("Draft reset.");
	}

	return (
		<Panel title="Selected Building">
			{editorDraft && selectedAppearance ? (
				<>
					<div className={styles.editorHeader}>
						<div
							className={styles.editorPreview}
							style={assignInlineVars({
								[styles.dynamicColorVar]: selectedAppearance.color,
							})}
						>
							<span className={styles.editorPreviewMark}>
								{selectedAppearance.mark.slice(0, 2)}
							</span>
						</div>
						<div className={styles.editorHeaderText}>
							<div className={styles.editorTitle}>
								{selectedTypeLabel || "New building"}
							</div>
							<div className={styles.editorHint}>
								Apply commits the draft. JSON is an advanced editor.
							</div>
						</div>
					</div>

					<div className={styles.editorFieldGrid}>
						<label className={styles.fieldLabel}>
							Key
							<input
								value={editorDraft.key}
								onChange={(event) =>
									updateDraftField("key", event.target.value)
								}
								className={styles.textInput}
							/>
						</label>
						<label className={styles.fieldLabel}>
							Road Distance Max
							<input
								value={editorDraft.roadDistanceMax}
								onChange={(event) =>
									updateDraftField("roadDistanceMax", event.target.value)
								}
								className={styles.textInput}
								placeholder="blank or 0+"
							/>
						</label>
						<label className={styles.fieldLabel}>
							Footprint W
							<input
								value={editorDraft.footprintW}
								onChange={(event) =>
									updateDraftField("footprintW", event.target.value)
								}
								className={styles.textInput}
								placeholder="1"
							/>
						</label>
						<label className={styles.fieldLabel}>
							Footprint H
							<input
								value={editorDraft.footprintH}
								onChange={(event) =>
									updateDraftField("footprintH", event.target.value)
								}
								className={styles.textInput}
								placeholder="1"
							/>
						</label>
						<label className={styles.fieldLabel}>
							Residents
							<input
								value={editorDraft.residents}
								onChange={(event) =>
									updateDraftField("residents", event.target.value)
								}
								className={styles.textInput}
								placeholder="0"
							/>
						</label>
						<label className={styles.fieldLabel}>
							Happiness
							<input
								value={editorDraft.happiness}
								onChange={(event) =>
									updateDraftField("happiness", event.target.value)
								}
								className={styles.textInput}
								placeholder="0"
							/>
						</label>
						<label className={styles.fieldLabel}>
							Color
							<input
								value={editorDraft.color}
								onChange={(event) =>
									updateDraftField("color", event.target.value)
								}
								className={styles.textInput}
								placeholder="#27ae60 or hsl(...)"
							/>
						</label>
						<label className={styles.fieldLabel}>
							Mark
							<input
								value={editorDraft.mark}
								onChange={(event) =>
									updateDraftField("mark", event.target.value)
								}
								className={styles.textInput}
								placeholder="emoji or short label"
								maxLength={8}
							/>
						</label>
					</div>

					<div className={styles.resourceEditorGrid}>
						<label className={styles.fieldLabel}>
							Production
							<textarea
								value={editorDraft.productionText}
								onChange={(event) =>
									updateDraftField("productionText", event.target.value)
								}
								className={styles.smallTextarea}
								placeholder={"food: 14\nwork: -5"}
							/>
						</label>
						<label className={styles.fieldLabel}>
							Consumption
							<textarea
								value={editorDraft.consumptionText}
								onChange={(event) =>
									updateDraftField("consumptionText", event.target.value)
								}
								className={styles.smallTextarea}
								placeholder="work: 5"
							/>
						</label>
						<label className={styles.fieldLabel}>
							Storage
							<textarea
								value={editorDraft.storageText}
								onChange={(event) =>
									updateDraftField("storageText", event.target.value)
								}
								className={styles.smallTextarea}
								placeholder="food: 100"
							/>
						</label>
					</div>

					<div className={styles.resourceHeader}>Requirements</div>
					<div className={styles.requirementList}>
						{editorDraft.requirements.map((req, index) => (
							<div key={index} className={styles.requirementCard}>
								<div className={styles.editorFieldGrid}>
									<label className={styles.fieldLabel}>
										Type
										<select
											value={req.type}
											onChange={(event) =>
												updateRequirement(
													index,
													"type",
													event.target.value as RequirementDraft["type"],
												)
											}
											className={styles.selectInput}
										>
											<option value="count">count</option>
											<option value="environment">environment</option>
										</select>
									</label>
									<label className={styles.fieldLabel}>
										Target
										<input
											value={req.target}
											onChange={(event) =>
												updateRequirement(index, "target", event.target.value)
											}
											className={styles.textInput}
										/>
									</label>
									<label className={styles.fieldLabel}>
										Radius
										<input
											value={req.radius}
											onChange={(event) =>
												updateRequirement(index, "radius", event.target.value)
											}
											className={styles.textInput}
										/>
									</label>
									<label className={styles.fieldLabel}>
										Operator
										<select
											value={req.operator}
											onChange={(event) =>
												updateRequirement(
													index,
													"operator",
													event.target.value as RequirementDraft["operator"],
												)
											}
											className={styles.selectInput}
										>
											{requirementOperators.map((operator) => (
												<option key={operator} value={operator}>
													{operator}
												</option>
											))}
										</select>
									</label>
									<label className={styles.fieldLabel}>
										Value
										<input
											value={req.value}
											onChange={(event) =>
												updateRequirement(index, "value", event.target.value)
											}
											className={styles.textInput}
										/>
									</label>
								</div>
								<div className={styles.editorActions}>
									<Btn onClick={() => removeRequirement(index)} bg="#7c2d12">
										Remove requirement
									</Btn>
								</div>
							</div>
						))}
					</div>

					<div className={styles.actionsRow}>
						<Btn onClick={addRequirement} bg="#374151">
							Add requirement
						</Btn>
						<Btn onClick={handleApplyDraft} bg="#1f6f4a">
							Apply
						</Btn>
						<Btn onClick={handleResetDraft} bg="#4b5563">
							Reset
						</Btn>
						{selectedType && (
							<Btn onClick={() => onDuplicate(selectedType)} bg="#374151">
								Duplicate
							</Btn>
						)}
						{selectedType && (
							<Btn onClick={() => onDelete(selectedType)} bg="#7c2d12">
								Delete
							</Btn>
						)}
					</div>

					<label className={styles.fieldLabel}>
						JSON
						<textarea
							value={editorJson}
							onChange={(event) => handleEditorJsonChange(event.target.value)}
							className={styles.textarea}
							placeholder="Edit the selected building JSON"
						/>
					</label>

					{editorJsonError && (
						<div className={styles.errorText}>JSON: {editorJsonError}</div>
					)}
					{editorEvaluation && editorEvaluation.issues.length > 0 && (
						<div className={styles.errorText}>
							Editor: {editorEvaluation.issues[0]} (
							{editorEvaluation.issues.length} issue
							{editorEvaluation.issues.length === 1 ? "" : "s"})
						</div>
					)}
					{editorMessage && (
						<div className={styles.infoText}>{editorMessage}</div>
					)}
				</>
			) : (
				<div className={styles.emptyEditor}>
					Select or add a building to edit its configuration.
				</div>
			)}
		</Panel>
	);
}
