/** A setting the 3D view declares (`placeEditor/settings.ts`), drawn by what it says it is. */

import { type ComponentType, lazy, Suspense, useContext, useMemo } from "react";
import { type ColourSetProps, type SettingDecl, shownChoices } from "../extensions/index.js";
import { ColourSwatches } from "./ColourSwatches.jsx";
import { cx } from "./cx.js";
import { ErrorBoundary } from "./ErrorBoundary.jsx";
import { isChanged, type SettingValue } from "./extensionSettings.js";
import { Icon } from "./icons.jsx";
import { StepSlider } from "./StepSlider.jsx";
import { matches, says, stoodAt } from "./settingsList.js";
import { Row, Search, Toggle } from "./settingsParts.jsx";

/** Several colours with an editor of their own, across the page; searched for by its name as a row is. */
function ColourSetting({
	decl,
	load,
	...editor
}: ColourSetProps & {
	decl: SettingDecl;
	load: () => Promise<{ default: ComponentType<ColourSetProps> }>;
}) {
	const { query, page } = useContext(Search);
	const Editor = useMemo(() => lazy(load), [load]);
	if (query && !page && !says(decl, query) && !matches(query, stoodAt(decl.key))) return null;
	return (
		<div className="setting setting--colours" data-setting={decl.key}>
			<ErrorBoundary what={decl.title}>
				<Suspense fallback={null}>
					<Editor {...editor} />
				</Suspense>
			</ErrorBoundary>
		</div>
	);
}

/**
 * A setting an extension declared: a switch for a boolean; for a choice,
 * buttons side by side when there are four or fewer, a dropdown when more. One
 * not at its default is marked, with a way back.
 */
export function DeclaredSetting({
	decl,
	value,
	values,
	showNegative = false,
	onChange,
	onReset,
}: {
	decl: SettingDecl;
	value: SettingValue;
	/** Every setting of the extension's, for one that goes by another. */
	values: Readonly<Record<string, SettingValue>>;
	/** Choices marked as slowing tested devices shown: see NEGATIVE_IMPACT_KEY. */
	showNegative?: boolean;
	/** This setting's, or `key`'s. */
	onChange: (value: SettingValue, key?: string) => void;
	onReset: () => void;
}) {
	if (decl.type === "colours" && decl.editor)
		return (
			<ColourSetting
				decl={decl}
				load={decl.editor}
				values={values}
				onSet={(next) => {
					for (const [key, one] of Object.entries(next)) onChange(one, key);
				}}
			/>
		);
	if (decl.type === "colours")
		return (
			<Row
				label={decl.title}
				help={decl.help}
				detail={decl.detail}
				setting={decl.key}
				words={decl.words}
			>
				<ColourSwatches
					dropper={false}
					swatches={decl.swatches(values)}
					onPick={(index, rgb) => {
						for (const [key, next] of Object.entries(decl.picked(values, index, rgb)))
							onChange(next, key);
					}}
				/>
			</Row>
		);
	// What a choice comes to here, where the extension works that out as Settings draws.
	const shown = decl.type === "choice" ? (decl.labels?.() ?? {}) : {};
	const labelOf = (choice: { value: string; label: string }) => shown[choice.value] ?? choice.label;
	const choices = decl.type === "choice" ? shownChoices(decl.choices, showNegative, value) : [];
	// Each marked choice shown, and what it did on the devices tested.
	const warnings = choices
		.filter((c) => c.negative)
		.map((c) => `${labelOf(c)}: ${c.negative}`)
		.join(" ");
	const detail = warnings ? [decl.detail, warnings].filter(Boolean).join(" ") : decl.detail;
	const resetTo =
		decl.type === "boolean"
			? decl.default
				? decl.on
				: decl.off
			: (decl.choices.map(labelOf).at(decl.choices.findIndex((c) => c.value === decl.default)) ??
				decl.default);
	return (
		<Row
			label={decl.title}
			help={decl.help}
			detail={detail}
			setting={decl.key}
			words={decl.words}
			changed={isChanged(decl, value)}
			onReset={onReset}
			resetTitle={`Reset to ${resetTo}`}
		>
			{decl.type === "boolean" ? (
				<Toggle
					on={value === true}
					label={value === true ? decl.on : decl.off}
					onChange={(on) => onChange(on)}
				/>
			) : decl.slider ? (
				<StepSlider
					label={decl.title}
					stops={choices.map((choice) => ({ value: choice.value, text: labelOf(choice) }))}
					value={String(value)}
					onChange={(next) => onChange(next)}
				/>
			) : choices.length <= 4 ? (
				<div className="segmented">
					{choices.map((choice) => (
						<button
							key={choice.value}
							type="button"
							className={cx(value === choice.value && "on", choice.negative && "negative-choice")}
							title={choice.negative}
							onClick={() => onChange(choice.value)}
						>
							{choice.negative && <Icon name="warning" size={12} />}
							{labelOf(choice)}
						</button>
					))}
				</div>
			) : (
				<select
					className="tb"
					value={String(value)}
					aria-label={decl.title}
					onChange={(e) => onChange(e.target.value)}
				>
					{choices.map((choice) => (
						<option key={choice.value} value={choice.value}>
							{choice.negative ? `${labelOf(choice)} (slowed tested devices)` : labelOf(choice)}
						</option>
					))}
				</select>
			)}
		</Row>
	);
}
