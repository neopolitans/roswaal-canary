import { useEffect, useRef } from "react";
import { useShowing } from "../pageHost.jsx";
import { type Offers, offer } from "./offers.js";

/** `useOffers`, for a component that draws before it has any. */
export function Offering({ now }: { now: () => Offers }): null {
	useOffers(now);
	return null;
}

/** Offers what `now` answers with while the component is there and its window is the one in front. */
export function useOffers(now: () => Offers): void {
	const showing = useShowing();
	const latest = useRef(now);
	latest.current = () => (showing() ? now() : {});
	useEffect(() => offer(() => latest.current()), []);
}
