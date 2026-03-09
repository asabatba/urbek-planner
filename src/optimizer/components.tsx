import type { CSSProperties, ReactNode } from "react";
import * as styles from "./components.css";
import { assignInlineVars } from "./inline-vars";

type PanelProps = {
	title: string;
	children: ReactNode;
};

type LabProps = {
	text: string;
	children: ReactNode;
};

type NumberInputProps = {
	value: number;
	onChange: (value: number) => void;
	min: number;
	max: number;
};

type ButtonProps = {
	onClick: () => void;
	disabled?: boolean;
	bg?: string;
	children: ReactNode;
};

type RowProps = {
	l: string;
	v: number | string;
	clr: CSSProperties["color"];
};

export function Panel({ title, children }: PanelProps) {
	return (
		<div className={styles.panel}>
			<div className={styles.panelTitle}>{title}</div>
			{children}
		</div>
	);
}

export function Lab({ text, children }: LabProps) {
	return (
		<label className={styles.label}>
			{text}
			{children}
		</label>
	);
}

export function NI({ value, onChange, min, max }: NumberInputProps) {
	return (
		<input
			type="number"
			value={value}
			min={min}
			max={max}
			onChange={(e) =>
				onChange(
					Math.max(min, Math.min(max, parseInt(e.target.value, 10) || min)),
				)
			}
			className={styles.numberInput}
		/>
	);
}

export function Btn({ onClick, disabled = false, bg, children }: ButtonProps) {
	const buttonVars = assignInlineVars({
		[styles.buttonBgVar]: bg ?? "transparent",
	});

	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			className={styles.button}
			style={buttonVars}
		>
			{children}
		</button>
	);
}

export function Row({ l, v, clr }: RowProps) {
	const rowVars = assignInlineVars({
		[styles.rowValueColorVar]: clr,
	});

	return (
		<div className={styles.row} style={rowVars}>
			<span className={styles.rowLabel}>{l}</span>
			<span className={styles.rowValue}>{v}</span>
		</div>
	);
}
