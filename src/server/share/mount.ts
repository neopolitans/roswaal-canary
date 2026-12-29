/**
 * What the daemon answers its own page about Share View, under `/api/share`:
 * on this computer alone, and with the daemon's key, as all of its API.
 */

import path from "node:path";
import type express from "express";
import { opener } from "../../core/shareWire.js";
import { errorResponse, HttpError } from "../errors.js";
import { isPublicToWindows, type ShareSwitch } from "./keeping.js";
import { homeNetworks } from "./networks.js";
import { fieldsOf } from "./said.js";
import { Line, type Share } from "./share.js";

/** One message of the editor's to its views at most: a place's whole sketch may be one. */
const MOST = 400_000_000;

export function mountShare(app: express.Express, share: Share, own: ShareSwitch): void {
	const failed = (res: express.Response, err: unknown) => {
		const { status, body } = errorResponse(err);
		res.status(status).json(body);
	};

	/** Where it could open. `isPublic`: Windows treats that network as a public one. */
	app.get("/api/share", (_req, res) => {
		const networks = homeNetworks();
		Promise.all(
			networks.map(async ({ address, name }) => {
				const isPublic = await isPublicToWindows(address);
				return { address, name, isPublic: isPublic === true };
			}),
		).then(
			(all) =>
				res.json({
					...{ networks: all, system: process.platform },
					// What Windows' firewall asks about: `node.exe`, where it was installed with npm.
					program: path.basename(process.execPath),
				}),
			(err) => failed(res, err),
		);
	});

	/** Whether it is switched on. */
	app.get("/api/share/on", (_req, res) => {
		res.json({ on: own.isOn() });
	});

	/** The page's stream: while it lasts, Share View may be open. */
	app.get("/api/share/page", (_req, res) => {
		try {
			// Before the first word is written, which goes out as the page is let in.
			res.setHeader("Content-Type", "application/octet-stream");
			res.setHeader("Cache-Control", "no-store");
			res.on("close", share.pageCame(new Line(res)));
		} catch (err) {
			failed(res, err);
		}
	});

	/** What the editor said to its views. */
	app.post("/api/share/say", (req, res) => {
		const open = opener((value) => share.fromPage(value), MOST);
		req.on("data", (chunk: Buffer) => {
			try {
				open(chunk);
			} catch {
				req.destroy();
			}
		});
		req.on("end", () => res.status(204).end());
	});

	/** What is pressed on the page. */
	app.post("/api/share/do", (req, res) => {
		const { what, address, device, on } = fieldsOf(req.body);
		const run = async () => {
			if (what === "switch") {
				await own.set(on === true);
				if (on !== true) share.close("off");
				return;
			}
			if (what === "open") return share.open(address);
			if (what === "here") return share.pageHere();
			if (what === "close") return share.close();
			if (what === "forget") return share.forget();
			if (what === "code") return share.newCode();
			if (what === "in") return share.letIn(device);
			if (what === "remove") return share.remove(device);
			if (what === "draw") return share.letDraw(device, on === true);
			throw new HttpError(400, "Share View does not know that.");
		};
		run().then(
			() => res.json({ ok: true }),
			(err) => failed(res, err),
		);
	});
}
