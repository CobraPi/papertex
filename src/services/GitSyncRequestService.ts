// src/services/GitSyncRequestService.ts
// The editor menu opens GitHub/Git sync, which lives in the History panel.
// When that panel is not mounted yet, the request waits here until it is.
let requested = false;

export const gitSyncRequestService = {
	request(): void {
		requested = true;
	},
	/** Returns and clears a pending request. */
	take(): boolean {
		const value = requested;
		requested = false;
		return value;
	},
};
