/**
 * What the website has of Share View: a sheet with what it is, and that it
 * needs Roswaal installed. Nothing here reaches a network or another device,
 * and none of what does is in the website's build (`tests/sitebuild.test.ts`).
 */

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../icons.jsx";
import { LAYER } from "../layers.js";
import { ModalHead } from "../ModalParts.jsx";
import { pageHref } from "../pages.js";
import {
	INSTALL_DOCS,
	NEEDS_INSTALLED,
	setShareAbout,
	useShareAbout,
	WHAT_IT_IS,
} from "./elsewhere.js";
import "./shareAbout.css";

/** The way to the docs' part on installing. */
export function GetRoswaal({ primary }: { primary?: boolean }) {
	return (
		<a
			className={primary ? "tb primary share-get" : "tb share-get"}
			href={pageHref("docs", INSTALL_DOCS)}
			target="_blank"
			rel="noopener"
			onClick={() => setShareAbout(false)}
		>
			Get Roswaal
		</a>
	);
}

export function ShareAbout() {
	return useShareAbout() ? createPortal(<Sheet />, document.body) : null;
}

function Sheet() {
	const close = () => setShareAbout(false);
	useEffect(() => {
		const key = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			e.preventDefault();
			e.stopPropagation();
			setShareAbout(false);
		};
		addEventListener("keydown", key, true);
		return () => removeEventListener("keydown", key, true);
	}, []);
	return (
		<div
			className="dialog-backdrop share-about-back"
			style={{ zIndex: LAYER.menu + 1 }}
			onPointerDown={(e) => e.target === e.currentTarget && close()}
		>
			<div
				className="dialog dialog-panel share-about"
				role="dialog"
				aria-modal="true"
				aria-label="Share View"
			>
				<ModalHead icon="external" title="Share View" sub={NEEDS_INSTALLED} onClose={close} />
				<div className="dialog-body">
					<p>{WHAT_IT_IS}</p>
					<p className="share-about-off">
						<Icon name="check" size={15} /> Nothing is switched on here.
					</p>
				</div>
				<div className="dialog-actions">
					<button type="button" className="tb" onClick={close} autoFocus>
						Close
					</button>
					<GetRoswaal primary />
				</div>
			</div>
		</div>
	);
}
