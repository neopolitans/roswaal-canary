/**
 * The front page's Script stop has two sheets of cards: five in a row, and two for a window too narrow for them. The page's own
 * lines are run here with a window that changes its size.
 */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const script = readFileSync("scripts/lib/frontPage/front.script", "utf8").replace(/\r/g, "");
const line = (from: string, to: string) => {
	const a = script.indexOf(from);
	return script.slice(a, script.indexOf(to, a) + to.length);
};

/** The sheet of cards in a window of this size; `draw`: a picture is drawn. */
function page(width: number, height: number) {
	return new Function(
		"width",
		"height",
		`let laid=0;const view={clientWidth:width,clientHeight:height},upright={get matches(){return view.clientWidth<view.clientHeight}};
		const gl=new Proxy({},{get:()=>()=>{}}),document={createElement:()=>({getContext:()=>({drawImage(){}})})};
		const layout=(cards)=>({W:10,H:10,cards,tiles:[]}),got={pics:{script:{src:{width:10},layouts:{tall:layout(2),wide:layout(5)}}}};
		${line("function sheet(t){", "t.tall=")}${line("t.tall=", "}").slice("t.tall=".length)}
		${line("const picTall=", ";")}
		const lay=sheet;sheet=t=>{laid++;lay(t)};
		const G={pt:{im:{naturalWidth:10}}};sheet(G.pt);laid=0;let GASP;
		return{draw(){${line("const tall=picTall(),pt=G&&G.pt;", "sheet(pt);")}}},size(w,h){view.clientWidth=w;view.clientHeight=h},cards:()=>G.pt.L.cards,laid:()=>laid}`,
	)(width, height) as {
		draw: () => void;
		size: (w: number, h: number) => void;
		cards: () => number;
		laid: () => number;
	};
}

it("has five cards in a wide window and two in a narrow one, as the window changes", () => {
	const p = page(1400, 1000);
	expect(p.cards()).toBe(2);
	p.size(1728, 1000);
	p.draw();
	expect(p.cards()).toBe(5);
	p.size(800, 1200);
	p.draw();
	expect(p.cards()).toBe(2);
});

it("lays them once for a window, not at every picture", () => {
	for (const [w, h] of [
		[1400, 1000],
		[1728, 1000],
		[800, 1200],
	]) {
		const p = page(w, h);
		for (let n = 0; n < 60; n++) p.draw();
		expect(p.laid(), `${w} by ${h}`).toBe(0);
	}
});
