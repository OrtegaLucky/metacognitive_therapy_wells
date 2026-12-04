import { getProfile } from '$lib/server/stages.js';
import { hasAvatar3d } from '$lib/server/avatar.js';

export function load({ locals }) {
	if (!locals.authed) return { authed: false };
	return { authed: true, stage: getProfile().current_stage, avatar3d: hasAvatar3d() };
}
