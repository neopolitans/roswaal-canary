import type { PanelId } from "../../../../app/panels.js";
import { useWorkspaceControls } from "../../../../app/Workspace.jsx";

/** On a phone or a tablet a panel is a drawer over the view: shut, once one goes somewhere from it, so that one sees where. */
export function useStepAside(): (id: PanelId) => void {
	const { compact, cardShown, toggleCard } = useWorkspaceControls();
	return (id) => {
		if (compact && cardShown(id)) toggleCard(id);
	};
}
