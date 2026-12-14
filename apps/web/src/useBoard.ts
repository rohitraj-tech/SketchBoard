import { useReducer } from 'react';
import { initialHistory, reduceHistory } from './history';
export const branches = [
  { name: 'Discover', detail: 'Research & insights', tone: 'mint' },
  { name: 'Design', detail: 'Concepts & prototypes', tone: 'peach' },
  { name: 'Deliver', detail: 'Build & launch', tone: 'blue' },
] as const;
/** Bind the document command reducer to React; the camera has its own state. */
export function useBoard() {
  return useReducer(reduceHistory, initialHistory);
}
