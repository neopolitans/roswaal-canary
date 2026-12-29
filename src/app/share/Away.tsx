/** How a device's own part is taken away: the same words as on the page it trusted by. */
export function Away() {
	return (
		<ul>
			<li>
				iPad and iPhone: Settings, General, VPN & Device Management, Roswaal at Home, Remove
				Profile.
			</li>
			<li>Android: Settings, Trusted credentials, User, Roswaal at Home, Remove.</li>
			<li>
				Windows: run certmgr.msc, Trusted Root Certification Authorities, Certificates, Roswaal at
				Home, Delete.
			</li>
			<li>Mac: Keychain Access, Roswaal at Home, Delete.</li>
		</ul>
	);
}
