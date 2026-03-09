import type { CSSProperties, ReactNode } from "react";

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
		<div
			style={{
				background: "#141820",
				border: "1px solid #1f2430",
				borderRadius: 6,
				padding: "6px 10px",
				marginBottom: 8,
			}}
		>
			<div
				style={{
					fontSize: 8,
					fontWeight: 700,
					textTransform: "uppercase",
					letterSpacing: 1.5,
					color: "#4b5260",
					marginBottom: 5,
				}}
			>
				{title}
			</div>
			{children}
		</div>
	);
}

export function Lab({ text, children }: LabProps) {
	return (
		<label
			style={{
				display: "flex",
				flexDirection: "column",
				gap: 1,
				fontSize: 8,
				color: "#4b5260",
			}}
		>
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
				onChange(Math.max(min, Math.min(max, parseInt(e.target.value, 10) || min)))
			}
			style={{
				fontFamily: "'JetBrains Mono', monospace",
				fontSize: 10,
				padding: "2px 5px",
				width: 46,
				background: "#0c0f16",
				color: "#c8cdd6",
				border: "1px solid #1f2430",
				borderRadius: 3,
				outline: "none",
			}}
		/>
	);
}

export function Btn({ onClick, disabled = false, bg, children }: ButtonProps) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			style={{
				fontFamily: "'JetBrains Mono', monospace",
				fontSize: 10,
				fontWeight: 600,
				padding: "4px 12px",
				borderRadius: 4,
				border: "none",
				cursor: disabled ? "not-allowed" : "pointer",
				background: disabled ? "#374151" : bg,
				color: "#e8e0d4",
				opacity: disabled ? 0.5 : 1,
			}}
		>
			{children}
		</button>
	);
}

export function Row({ l, v, clr }: RowProps) {
	return (
		<div
			style={{
				display: "flex",
				justifyContent: "space-between",
				fontSize: 10,
				marginBottom: 1,
			}}
		>
			<span style={{ color: "#9ca3af" }}>{l}</span>
			<span style={{ color: clr, fontWeight: 700 }}>{v}</span>
		</div>
	);
}
