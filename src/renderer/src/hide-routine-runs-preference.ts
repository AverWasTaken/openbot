import { createSignal } from "solid-js";

const HIDE_ROUTINE_RUNS_STORAGE_KEY = "openbot:hide-routine-runs";

let unsavedPreference: boolean | undefined;

function readHideRoutineRuns(): boolean {
  if (unsavedPreference !== undefined) return unsavedPreference;
  try {
    return window.localStorage.getItem(HIDE_ROUTINE_RUNS_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function writeHideRoutineRuns(hide: boolean): void {
  try {
    window.localStorage.setItem(HIDE_ROUTINE_RUNS_STORAGE_KEY, String(hide));
    unsavedPreference = undefined;
  } catch {
    unsavedPreference = hide;
  }
}

const [hideRoutineRuns, setHideRoutineRunsSignal] = createSignal(readHideRoutineRuns());

function readStorageIntoSignal(event: StorageEvent): void {
  if (event.key !== null && event.key !== HIDE_ROUTINE_RUNS_STORAGE_KEY) return;
  setHideRoutineRunsSignal(readHideRoutineRuns());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", readStorageIntoSignal);
  import.meta.hot?.dispose(() => {
    window.removeEventListener("storage", readStorageIntoSignal);
  });
}

export function useHideRoutineRuns(): () => boolean {
  return hideRoutineRuns;
}

export function setHideRoutineRuns(hide: boolean): void {
  writeHideRoutineRuns(hide);
  setHideRoutineRunsSignal(hide);
}
