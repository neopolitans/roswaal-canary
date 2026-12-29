/**
 * The page that tells a new device how to trust the computer, once, in steps
 * to tick off, and how that is taken away again. It is plain HTML with no
 * script: a device that does not trust yet has nothing here but this and the
 * certificate.
 *
 * Whoever gets past the browser's warning sees this page, and may take that
 * for the trust. So it begins by saying that nothing is done yet, the first
 * step is the one button there is, and the switch, which is as easily missed,
 * has a step of its own. What iPadOS asks and warns of on the way is named,
 * with what it means here. The last step is the one that shows it: the page
 * the other code opens says Not Secure, or no longer does.
 *
 * It does not show the certificate's fingerprint. Somebody between the two
 * could write any on it; the one to go by is on the computer's own screen.
 */

import { X509Certificate } from "node:crypto";
import type { KeptCertificate } from "./keeping.js";

interface Step {
	title: string;
	/** What to do, as HTML. */
	how: string;
	/** Said apart, as it is easily missed. */
	mind?: string;
	/** What the system asks and warns of there, and what that means here. */
	asks?: string;
}

const GET = (then: string): Step => ({
	title: "Get the certificate",
	how: `<a class="get" href="/roswaal-at-home.crt">Get the Certificate</a>${then}`,
});
/** The end, where one sees whether it was done. `again`: the step that is missing most often. */
const SCAN = (again: string, first = ""): Step => ({
	title: "Scan the other code",
	how: `${first}Go back to the code on the computer and scan it. The address at the top no longer says <b>Not Secure</b>: this device trusts the computer. If it still does, look at ${again} again.`,
	mind: "This page here goes on saying Not Secure until you load it again.",
});
/** The two sides of a comparison, wherever it is made. */
const ANOTHER = "Another number: stop, and take it out again.";
const WITHOUT =
	"You can use Share View without this. It works, but somebody else in the network could then pretend to be the computer.";

/** What it can be used for, whoever has what is kept of it: see `certificate.ts`. */
const ONLY =
	"The computer made it for addresses in your home network alone, and for no website on the internet. The key that could make more was thrown away at once.";

/** By system: the ways to trust it, and to take that away. The names of a menu may differ a little from version to version. */
const WAYS: readonly { name: string; steps: readonly Step[]; away: string }[] = [
	{
		name: "iPad and iPhone",
		steps: [
			GET(
				"Safari asks whether it may download a profile: press <b>Allow</b>. The page stays as it is, and you go on in Settings.",
			),
			{
				title: "Find it in Settings",
				how: "Open <b>Settings</b>. Near the top is <b>Profile Downloaded</b>. Press it, but do not press <b>Install</b> yet.",
			},
			{
				title: "Compare the number, then install",
				how: "Press <b>More Details</b>, then the certificate, and look for <b>SHA-256</b> among its fingerprints. It has to be the number on the computer's screen. The same: press <b>Install</b>. Another: press <b>Cancel</b>, and go no further.",
				mind: `You see no number? Install it, but do not do step 4 yet. Look again under <b>General</b>, <b>VPN &amp; Device Management</b>, <b>Roswaal at Home</b>, <b>More Details</b>. Still none: press <b>Remove Profile</b> there, and leave it at that. ${WITHOUT}`,
				asks: `iPadOS asks for this device's passcode, and warns of an <b>Unmanaged Root Certificate</b> and an <b>Unverified Profile</b>. It says so of every certificate that people make for themselves. ${ONLY} Press <b>Install</b> once more.`,
			},
			{
				title: "Switch it on",
				how: "In Settings: <b>General</b>, <b>About</b>, and at the very bottom <b>Certificate Trust Settings</b>. Switch on <b>Roswaal at Home</b>.",
				mind: "This is easily missed. Without it this device does not trust the computer, though it is installed.",
				asks: `iPadOS warns that third parties could view private data sent to websites. With a certificate of somebody else's that would be so, and that is why you compared the number. ${ONLY}`,
			},
			SCAN("step 4"),
		],
		away: "Settings, General, VPN &amp; Device Management, Roswaal at Home, Remove Profile.",
	},
	{
		name: "Android",
		steps: [
			GET("In Chrome. It is then among your downloads."),
			{
				title: "Install it",
				how: "Open <b>Settings</b> and search for <b>CA certificate</b>. Choose <b>Install anyway</b>, and then the file.",
			},
			{
				title: "Compare the number",
				how: `In Settings, search for <b>Trusted credentials</b>, <b>User</b>. Open Roswaal at Home and look for its <b>SHA-256 fingerprint</b>. It has to be the number on the computer's screen. ${ANOTHER}`,
				mind: `Do this at once: it is trusted from step 2 on. You see no number? Press <b>Remove</b> there, and leave it at that. ${WITHOUT}`,
			},
			SCAN("step 2"),
		],
		away: "Settings, Trusted credentials, User, Roswaal at Home, Remove.",
	},
	{
		name: "Windows",
		steps: [
			GET("Do not open the file yet."),
			{
				title: "Compare the number",
				how: "In the folder the file is in, run <code>certutil -hashfile roswaal-at-home.crt SHA256</code>. It has to be the number on the computer's screen, without the colons. Another: delete the file, and go no further.",
				mind: `You see no number? Delete the file, and leave it at that. ${WITHOUT}`,
			},
			{
				title: "Install it",
				how: "Open the file. <b>Install Certificate</b>, <b>Current User</b>, <b>Place all certificates in the following store</b>, <b>Trusted Root Certification Authorities</b>.",
				mind: "It has to be that store. Where Windows chooses one by itself, this device does not trust the computer.",
			},
			SCAN("step 3", "Close the browser and open it again. "),
		],
		away: "Run certmgr.msc: Trusted Root Certification Authorities, Certificates, Roswaal at Home, Delete.",
	},
	{
		name: "Mac",
		steps: [
			GET("Open the file. It is added to <b>Keychain Access</b>."),
			{
				title: "Compare the number",
				how: `Open Roswaal at Home in Keychain Access, and under <b>Details</b> look for <b>SHA-256</b> among its fingerprints. It has to be the number on the computer's screen. ${ANOTHER}`,
				mind: `You see no number? Delete it there, and leave it at that. ${WITHOUT}`,
			},
			{
				title: "Switch it on",
				how: "In the same window, under <b>Trust</b>, set <b>Secure Sockets Layer (SSL)</b> to <b>Always Trust</b>.",
				mind: "Without this the device does not trust the computer, though it is in the keychain.",
			},
			SCAN("step 3"),
		],
		away: "Keychain Access, Roswaal at Home, Delete.",
	},
];

const apart = (words?: string): string => (words ? `<p class="mind">${words}</p>` : "");
const step = ({ title, how, mind, asks }: Step, i: number): string =>
	`<li><label><input type="checkbox"> <b>${i + 1}. ${title}</b></label><p>${how}</p>${apart(asks)}${apart(mind)}</li>`;
const way = ({ name, steps, away }: (typeof WAYS)[number], i: number): string =>
	`<details${i === 0 ? " open" : ""}><summary>${name}</summary><ol>${steps
		.map(step)
		.join("")}</ol><p>To take it away again: ${away}</p></details>`;

/** The certificate's own name, which each computer has another of, for whoever looks for it in a list. */
const nameOf = (trust: Uint8Array): string =>
	/^CN=([\w ]+)$/m.exec(new X509Certificate(trust).subject)?.[1] ?? "Roswaal at Home";

const STYLE = `
:root { color-scheme: dark; }
body { margin: 0; background: #101419; color: #e6e9ee; font: 18px/1.5 system-ui, sans-serif; }
main { max-width: 38rem; margin: auto; padding: 32px 24px; }
h1 { font-size: 26px; margin: 0 0 6px; }
p { color: #c3cad5; margin: 6px 0 12px; }
ol { list-style: none; margin: 0; padding: 0; }
li { margin: 0 0 18px; }
label { display: flex; align-items: center; gap: 12px; min-height: 44px; }
input { flex: none; width: 24px; height: 24px; margin: 0; accent-color: #5b9bd5; }
li > p { margin-left: 36px; }
.mind, .look { padding: 10px 14px; border: 1px solid #46505e; border-radius: 9px; background: #1b2129; }
a { display: inline-block; margin: 8px 0 16px; padding: 12px 18px; border-radius: 9px; background: #3b6ea5; color: #fff; font: inherit; text-decoration: none; }
a.get { display: block; margin: 4px 0 12px; padding: 16px 20px; font-size: 20px; font-weight: 600; text-align: center; background: #4a90d0; }
details { border-top: 1px solid #2d333d; padding: 4px 0; }
summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; font-weight: 600; }
summary::before { content: "+"; width: 1.4em; }
details[open] summary::before { content: "\\2212"; }
code { overflow-wrap: anywhere; }
`;

export const trustPage = ({ until, trust }: Pick<KeptCertificate, "until" | "trust">): string =>
	`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Trust the Computer</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>Trust the Computer</h1>
<p class="look"><b>Nothing is done yet.</b> Going past the browser's warning only opened this page. This device trusts the computer once all the steps below are done.</p>
<p>Do this once on this device, and only for a computer of your own. Tick each step as you have done it. It holds in this network until ${until}.</p>
${WAYS.map(way).join("\n")}
</main>
</body>
</html>
`.replaceAll("Roswaal at Home", nameOf(trust));
