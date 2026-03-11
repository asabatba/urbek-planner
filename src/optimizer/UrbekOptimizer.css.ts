import { createVar, style, styleVariants } from "@vanilla-extract/css";
import { vars } from "./theme.css";

export const cellAreaWidthVar = createVar();
export const cellAreaHeightVar = createVar();
export const cellLeftVar = createVar();
export const cellTopVar = createVar();
export const cellWidthVar = createVar();
export const cellHeightVar = createVar();
export const cellRadiusVar = createVar();
export const cellColorVar = createVar();
export const dynamicColorVar = createVar();

export const app = style({
	minHeight: "100vh",
	padding: vars.space.page,
	background: vars.colors.appBg,
	color: vars.colors.text,
	fontFamily: vars.fonts.mono,
});

export const header = style({
	marginBottom: vars.space.xxxl,
});

export const title = style({
	fontSize: vars.fontSizes.xl,
	fontWeight: 800,
	margin: 0,
	color: vars.colors.textStrong,
	letterSpacing: "2px",
});

export const subtitle = style({
	fontSize: vars.fontSizes.sm,
	color: vars.colors.textMuted,
	marginTop: vars.space.xxs,
});

export const controls = style({
	display: "flex",
	gap: vars.space.lg,
	flexWrap: "wrap",
	alignItems: "flex-end",
	marginBottom: vars.space.xxl,
	padding: "8px 12px",
	borderRadius: vars.radii.lg,
	background: vars.colors.surface,
	border: `1px solid ${vars.colors.border}`,
});

export const elapsed = style({
	fontSize: vars.fontSizes.sm,
	color: vars.colors.textMuted,
});

export const pendingBadge = style({
	fontSize: vars.fontSizes.xs,
	color: vars.colors.warn,
	padding: "3px 6px",
	borderRadius: vars.radii.sm,
	border: `1px solid ${vars.colors.warn}`,
	background: "rgba(245, 158, 11, 0.08)",
});

export const statusCard = style({
	display: "grid",
	gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
	gap: vars.space.lg,
	padding: "8px 12px",
	marginBottom: vars.space.xxl,
	borderRadius: vars.radii.lg,
	background: vars.colors.surface,
	border: `1px solid ${vars.colors.border}`,
	"@media": {
		"screen and (max-width: 760px)": {
			gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
		},
	},
});

export const statusRow = style({
	display: "flex",
	justifyContent: "space-between",
	gap: vars.space.md,
	fontSize: vars.fontSizes.sm,
});

export const statusLabel = style({
	color: vars.colors.textMuted,
});

export const statusValue = style({
	color: vars.colors.textStrong,
	fontWeight: 700,
});

export const textarea = style({
	width: "100%",
	minHeight: "260px",
	fontFamily: vars.fonts.mono,
	fontSize: vars.fontSizes.sm,
	background: vars.colors.surfaceAlt,
	color: vars.colors.text,
	border: `1px solid ${vars.colors.border}`,
	borderRadius: vars.radii.lg,
	padding: vars.space.lg,
	resize: "vertical",
	boxSizing: "border-box",
});

export const textInput = style({
	width: "100%",
	boxSizing: "border-box",
	fontFamily: vars.fonts.mono,
	fontSize: vars.fontSizes.md,
	padding: "8px 10px",
	background: vars.colors.surfaceAlt,
	color: vars.colors.text,
	border: `1px solid ${vars.colors.border}`,
	borderRadius: vars.radii.md,
	outline: "none",
});

export const fieldLabel = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.xs,
	fontSize: vars.fontSizes.xs,
	color: vars.colors.textMuted,
	marginBottom: vars.space.lg,
});

export const errorText = style({
	color: vars.colors.error,
	fontSize: vars.fontSizes.sm,
	marginBottom: vars.space.lg,
});

export const infoText = style({
	color: vars.colors.info,
	fontSize: vars.fontSizes.sm,
	marginBottom: vars.space.lg,
});

export const content = style({
	display: "grid",
	gap: vars.space.xxxl,
	gridTemplateColumns:
		"minmax(360px, auto) minmax(280px, 360px) minmax(320px, 1fr)",
	alignItems: "start",
	"@media": {
		"screen and (max-width: 1180px)": {
			gridTemplateColumns: "minmax(360px, auto) minmax(320px, 1fr)",
		},
		"screen and (max-width: 860px)": {
			gridTemplateColumns: "1fr",
		},
	},
});

export const gridColumn = style({
	minWidth: 0,
});

export const gridBoard = style({
	position: "relative",
	width: cellAreaWidthVar,
	height: cellAreaHeightVar,
	background: vars.colors.surfaceAlt,
	borderRadius: vars.radii.lg,
	overflow: "hidden",
	border: `1px solid ${vars.colors.border}`,
	boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.02)",
});

export const gridCell = style({
	position: "absolute",
	left: cellLeftVar,
	top: cellTopVar,
	width: cellWidthVar,
	height: cellHeightVar,
	background: cellColorVar,
	borderRadius: cellRadiusVar,
	display: "flex",
	alignItems: "center",
	justifyContent: "center",
	color: "#ffffff",
	textShadow: "0 1px 1px rgba(0, 0, 0, 0.45)",
	overflow: "hidden",
});

export const gridCellButton = style({
	position: "absolute",
	left: cellLeftVar,
	top: cellTopVar,
	width: cellWidthVar,
	height: cellHeightVar,
	padding: 0,
	border: 0,
	background: "transparent",
	cursor: "pointer",
});

export const gridCellMark = style({
	fontWeight: 700,
	lineHeight: 1,
	pointerEvents: "none",
	userSelect: "none",
});

export const emptyState = style({
	width: "360px",
	height: "240px",
	display: "flex",
	alignItems: "center",
	justifyContent: "center",
	background: vars.colors.surfaceAlt,
	borderRadius: vars.radii.lg,
	border: `1px solid ${vars.colors.border}`,
	color: vars.colors.placeholder,
	fontSize: vars.fontSizes.lg,
});

export const hoveredInfo = style({
	marginTop: vars.space.xs,
	fontSize: vars.fontSizes.sm,
	color: vars.colors.textFaint,
	padding: "2px 6px",
	background: vars.colors.surface,
	borderRadius: vars.radii.sm,
	display: "inline-block",
});

export const hoveredType = style({
	color: dynamicColorVar,
	fontWeight: 700,
});

export const sidebar = style({
	minWidth: 0,
});

export const editorColumn = style({
	minWidth: 0,
});

export const actionsRow = style({
	display: "flex",
	gap: vars.space.md,
	marginBottom: vars.space.md,
	flexWrap: "wrap",
});

export const buildingList = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.xxs,
});

export const legendRow = style({
	display: "flex",
	alignItems: "center",
	gap: vars.space.sm,
	marginBottom: vars.space.xxs,
	fontSize: vars.fontSizes.sm,
	minWidth: 0,
});

export const legendButton = style({
	width: "100%",
	padding: "6px 8px",
	border: `1px solid transparent`,
	borderRadius: vars.radii.md,
	background: "transparent",
	cursor: "pointer",
	textAlign: "left",
	color: "inherit",
});

export const legendRowSelected = style({
	background: "rgba(96, 165, 250, 0.08)",
	borderColor: vars.colors.info,
});

export const legendRowDisabled = style({
	opacity: 0.45,
});

export const checkbox = style({
	margin: 0,
	flexShrink: 0,
});

export const colorSwatch = style({
	width: "10px",
	height: "10px",
	borderRadius: "2px",
	background: dynamicColorVar,
	flexShrink: 0,
});

export const markBadge = style({
	minWidth: "24px",
	height: "18px",
	display: "inline-flex",
	alignItems: "center",
	justifyContent: "center",
	borderRadius: vars.radii.sm,
	background: vars.colors.surfaceAlt,
	color: vars.colors.textStrong,
	fontSize: vars.fontSizes.xs,
	border: `1px solid ${vars.colors.border}`,
	flexShrink: 0,
});

export const legendName = style({
	color: vars.colors.textStrong,
	fontWeight: 600,
	whiteSpace: "nowrap",
});

export const legendOff = style({
	color: vars.colors.error,
	fontSize: vars.fontSizes.xs,
	flexShrink: 0,
});

export const legendSize = style({
	color: vars.colors.textMuted,
	flexShrink: 0,
});

export const legendProduction = style({
	color: vars.colors.textMuted,
	marginLeft: "auto",
	whiteSpace: "nowrap",
	overflow: "hidden",
	textOverflow: "ellipsis",
});

export const legendRequirements = style({
	color: vars.colors.warn,
	fontSize: vars.fontSizes.xs,
	flexShrink: 0,
});

export const roadLabel = style({
	color: vars.colors.textMuted,
});

export const resourceSection = style({
	borderTop: `1px solid ${vars.colors.border}`,
	paddingTop: vars.space.xs,
	marginTop: vars.space.xs,
});

export const resourceHeader = style({
	fontSize: vars.fontSizes.xs,
	color: vars.colors.textMuted,
	textTransform: "uppercase",
	letterSpacing: "1px",
	marginBottom: vars.space.xxs,
});

export const statRow = style({
	display: "flex",
	justifyContent: "space-between",
	fontSize: vars.fontSizes.md,
	marginBottom: vars.space.px,
	gap: vars.space.md,
});

export const statKey = style({
	color: vars.colors.textFaint,
});

export const netValue = styleVariants({
	positive: {
		color: vars.colors.success,
		fontWeight: 700,
	},
	negative: {
		color: vars.colors.error,
		fontWeight: 700,
	},
});

export const perTile = style({
	color: vars.colors.textMuted,
	fontSize: vars.fontSizes.xs,
});

export const countsType = style({
	color: dynamicColorVar,
});

export const countsActive = style({
	color: vars.colors.success,
});

export const countsTotal = style({
	color: vars.colors.textMuted,
});

export const log = style({
	fontSize: vars.fontSizes.xs,
	maxHeight: "130px",
	overflowY: "auto",
	lineHeight: 1.5,
	color: vars.colors.textMuted,
});

export const logLine = style({
	color: dynamicColorVar,
});

export const editorHeader = style({
	display: "flex",
	alignItems: "center",
	gap: vars.space.lg,
	marginBottom: vars.space.lg,
});

export const editorPreview = style({
	width: "44px",
	height: "44px",
	borderRadius: vars.radii.md,
	background: dynamicColorVar,
	display: "flex",
	alignItems: "center",
	justifyContent: "center",
	color: "#ffffff",
	flexShrink: 0,
});

export const editorPreviewMark = style({
	fontSize: vars.fontSizes.lg,
	fontWeight: 700,
});

export const editorHeaderText = style({
	minWidth: 0,
});

export const editorTitle = style({
	fontSize: vars.fontSizes.md,
	fontWeight: 700,
	color: vars.colors.textStrong,
	marginBottom: vars.space.xxs,
});

export const editorHint = style({
	fontSize: vars.fontSizes.xs,
	color: vars.colors.textMuted,
});

export const editorFieldGrid = style({
	display: "grid",
	gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
	gap: vars.space.lg,
	"@media": {
		"screen and (max-width: 520px)": {
			gridTemplateColumns: "1fr",
		},
	},
});

export const resourceEditorGrid = style({
	display: "grid",
	gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
	gap: vars.space.lg,
	"@media": {
		"screen and (max-width: 760px)": {
			gridTemplateColumns: "1fr",
		},
	},
});

export const smallTextarea = style({
	width: "100%",
	minHeight: "96px",
	fontFamily: vars.fonts.mono,
	fontSize: vars.fontSizes.sm,
	background: vars.colors.surfaceAlt,
	color: vars.colors.text,
	border: `1px solid ${vars.colors.border}`,
	borderRadius: vars.radii.lg,
	padding: vars.space.lg,
	resize: "vertical",
	boxSizing: "border-box",
});

export const requirementList = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.md,
	marginBottom: vars.space.lg,
});

export const requirementCard = style({
	border: `1px solid ${vars.colors.border}`,
	borderRadius: vars.radii.lg,
	padding: vars.space.lg,
	background: vars.colors.surfaceAlt,
});

export const editorActions = style({
	display: "flex",
	justifyContent: "flex-end",
	gap: vars.space.md,
	flexWrap: "wrap",
	marginBottom: vars.space.lg,
});

export const emptyEditor = style({
	color: vars.colors.textMuted,
	fontSize: vars.fontSizes.sm,
	padding: vars.space.xs,
});

export const selectInput = style({
	width: "100%",
	boxSizing: "border-box",
	fontFamily: vars.fonts.mono,
	fontSize: vars.fontSizes.md,
	padding: "8px 10px",
	background: vars.colors.surfaceAlt,
	color: vars.colors.text,
	border: `1px solid ${vars.colors.border}`,
	borderRadius: vars.radii.md,
	outline: "none",
});

export const inlineLabel = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.xs,
	fontSize: vars.fontSizes.xs,
	color: vars.colors.textMuted,
	flex: 1,
});

export const filterRow = style({
	display: "flex",
	gap: vars.space.md,
	marginBottom: vars.space.md,
});

export const countButton = style({
	padding: 0,
	border: 0,
	background: "transparent",
	cursor: "pointer",
	textAlign: "left",
	fontFamily: vars.fonts.mono,
});

export const resultInspector = style({
	display: "flex",
	flexDirection: "column",
	gap: vars.space.sm,
});

export const mapPreview = style({
	margin: 0,
	padding: vars.space.lg,
	borderRadius: vars.radii.md,
	background: vars.colors.surfaceAlt,
	border: `1px solid ${vars.colors.border}`,
	fontSize: vars.fontSizes.sm,
	color: vars.colors.text,
	whiteSpace: "pre-wrap",
});
