/**
 * The page that tells a new device how to trust this computer, once, and how
 * that is taken away again. It is plain HTML with no script: a device that
 * does not trust yet has nothing here but this and the certificate.
 *
 * It does not show the certificate's fingerprint. Somebody between the two
 * could write any on it; the one to go by is on the computer's own screen.
 */

import type { KeptCertificate } from "./keeping.js";

const CHECK =
	"Before you install it, open its details and compare the <b>SHA-256 fingerprint</b> with the one on the computer's screen. Go on only if they are the same.";
/** By system: the ways to trust it, and to take that away. The names of a menu may differ a little from version to version. */
const WAYS: readonly { name: string; trust: readonly string[]; away: string }[] = [
	{
		name: "iPad and iPhone",
		trust: [
			"Press <b>Get the Certificate</b> above, in Safari, and <b>Allow</b>.",
			`Open <b>Settings</b>. At the top is <b>Profile Downloaded</b>. ${CHECK} Then <b>Install</b>.`,
			"In Settings: <b>General</b>, <b>About</b>, and at the bottom <b>Certificate Trust Settings</b>. Switch on <b>Roswaal at Home</b>.",
			"Scan the other code on the computer.",
		],
		away: "Settings, General, VPN &amp; Device Management, Roswaal at Home, Remove Profile.",
	},
	{
		name: "Android",
		trust: [
			"Press <b>Get the Certificate</b> above, in Chrome.",
			"Open <b>Settings</b> and search for <b>CA certificate</b>. Choose <b>Install anyway</b>, and then the file.",
			"In Settings, search for <b>Trusted credentials</b>, <b>User</b>. Open Roswaal at Home there, and compare its <b>SHA-256 fingerprint</b> with the one on the computer's screen. If they differ, remove it.",
			"Scan the other code on the computer.",
		],
		away: "Settings, Trusted credentials, User, Roswaal at Home, Remove.",
	},
	{
		name: "Windows",
		trust: [
			"Press <b>Get the Certificate</b> above and open the file.",
			"This window shows a <b>SHA-1 thumbprint</b> and not the longer one. To compare, run <code>certutil -hashfile roswaal-at-home.crt SHA256</code> in the folder it is in. Go on only if it is the one on the other computer's screen.",
			"<b>Install Certificate</b>, <b>Current User</b>, <b>Place all certificates in the following store</b>, <b>Trusted Root Certification Authorities</b>.",
			"Open the browser again, and the address on the computer's screen.",
		],
		away: "Run certmgr.msc: Trusted Root Certification Authorities, Certificates, Roswaal at Home, Delete.",
	},
	{
		name: "Mac",
		trust: [
			"Press <b>Get the Certificate</b> above and open the file. It is added to <b>Keychain Access</b>.",
			`Open Roswaal at Home there. ${CHECK}`,
			"Under <b>Trust</b>, set <b>Secure Sockets Layer (SSL)</b> to <b>Always Trust</b>.",
			"Open the address on the computer's screen.",
		],
		away: "Keychain Access, Roswaal at Home, Delete.",
	},
];

const steps = ({ name, trust, away }: (typeof WAYS)[number], open: boolean): string =>
	`<details${open ? " open" : ""}><summary>${name}</summary><ol>${trust
		.map((step) => `<li>${step}</li>`)
		.join("")}</ol><p>To take it away again: ${away}</p></details>`;

export const trustPage = ({ until }: Pick<KeptCertificate, "until">): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Trust This Computer</title>
<style>
:root { color-scheme: dark; }
body { margin: 0; background: #101419; color: #e6e9ee; font: 18px/1.5 system-ui, sans-serif; }
main { max-width: 38rem; margin: auto; padding: 32px 24px; }
h1 { font-size: 26px; margin: 0 0 6px; }
p { color: #c3cad5; }
li { margin: 12px 0; }
a { display: inline-block; margin: 8px 0 16px; padding: 12px 18px; border-radius: 9px; background: #3b6ea5; color: #fff; text-decoration: none; }
details { border-top: 1px solid #2d333d; padding: 4px 0; }
summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; font-weight: 600; }
summary::before { content: "+"; width: 1.4em; }
details[open] summary::before { content: "\\2212"; }
code { overflow-wrap: anywhere; }
</style>
</head>
<body>
<main>
<h1>Trust This Computer</h1>
<p>Once on each device, and only for a computer of your own. It holds in this network until ${until}.</p>
<a href="/roswaal-at-home.crt">Get the Certificate</a>
${WAYS.map((way, i) => steps(way, i === 0)).join("\n")}
</main>
</body>
</html>
`;
