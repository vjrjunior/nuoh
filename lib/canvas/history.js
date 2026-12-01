export const HISTORY = 100;

export function history() {
  return { past: [], future: [], key: null };
}

export function record(state, snapshot, key = null) {
  if (key && state.key === key && state.past.length) return { past: state.past, future: [], key };
  return { past: [...state.past, snapshot].slice(-HISTORY), future: [], key };
}

export function undo(state, present) {
  if (!state.past.length) return null;
  return { state: { past: state.past.slice(0, -1), future: [present, ...state.future], key: null }, model: state.past.at(-1) };
}

export function redo(state, present) {
  if (!state.future.length) return null;
  return { state: { past: [...state.past, present], future: state.future.slice(1), key: null }, model: state.future[0] };
}
