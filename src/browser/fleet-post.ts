// The write behind every press of the Fleet's actions (docs/adr/0021), which today's page (src/browser/fleet.ts, src/browser/go.ts) and the factory (src/browser/factory-acts.ts) share: one action on one Feature, posted to the page's own server.
// why the page's server refused a press, as its answer says; nothing when it says none
async function fleetWhy(res: Response): Promise<string> {
	try {
		const body: unknown = await res.json();
		return typeof body === 'object' &&
			body !== null &&
			'why' in body &&
			typeof body.why === 'string'
			? body.why
			: '';
	} catch {
		return '';
	}
}
// posts one action on one Feature to the page's own server, and says how it went
async function fleetPost(action: string, target: string): Promise<{ ok: boolean; text: string }> {
	const failed = action === 'takeBack' ? TAKE_BACK.failed : String(FLEET_FAILED[action]);
	try {
		const res = await fetch(ACTION_PATH + action + '?feature=' + encodeURIComponent(target), {
			method: 'POST'
		});
		const said = await fleetWhy(res);
		return res.ok
			? { ok: true, text: action === 'takeBack' ? TAKE_BACK.done : String(FLEET_DONE[action]) }
			: {
					ok: false,
					text: failed + ': ' + (said || unansweredWhy(res.status))
				};
	} catch {
		return { ok: false, text: failed + ': ' + unansweredWhy(0) };
	}
}
