import { useCallback, useEffect, useState } from "react";
import seed from "../../data/sample-groups.json";
import { appReducer, type AppAction } from "./reducer";
import { loadAppState, persistAppState, type LoadAppStateResult } from "../infrastructure/storage";
import type { AppState } from "../domain/types";

export interface AppRuntime extends LoadAppStateResult {
  state: AppState;
}

function browserStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function initializeRuntime(): AppRuntime {
  return loadAppState(browserStorage(), seed);
}

export function useExpenseApp() {
  const [runtime, setRuntime] = useState<AppRuntime>(initializeRuntime);

  const dispatch = useCallback((action: AppAction) => {
    setRuntime((previous) => {
      const state = appReducer(previous.state, action);
      const persisted = persistAppState(browserStorage(), state);
      return {
        ...previous,
        state,
        persistence: persisted ? "persistent" : "volatile",
      };
    });
  }, []);

  const resetDemo = useCallback(() => {
    const storage = browserStorage();
    try {
      storage?.removeItem("expense-splitter:state");
    } catch {
      // The next load still gives the user an in-memory demo session.
    }
    setRuntime(initializeRuntime());
  }, []);

  const synchronizeRecurrences = useCallback(() => {
    setRuntime((previous) => {
      let next = previous.state;
      for (const group of previous.state.groups) {
        next = appReducer(next, {
          type: "recurrences/synchronized",
          groupId: group.id,
        });
      }
      const persisted = persistAppState(browserStorage(), next);
      return {
        ...previous,
        state: next,
        persistence: persisted ? "persistent" : "volatile",
      };
    });
  }, []);

  useEffect(() => {
    synchronizeRecurrences();
  }, [synchronizeRecurrences]);

  return { runtime, dispatch, resetDemo };
}
