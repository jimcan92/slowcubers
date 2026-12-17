class UiState {
	/** True while the timer runs: the layout hides all navigation chrome. */
	focus = $state(false);
}

export const ui = new UiState();
