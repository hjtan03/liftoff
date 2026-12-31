import { Component, type ErrorInfo, type ReactNode } from "react";
import { removeStorage } from "../browserStorage";
import { reportError } from "../errorReporting";
import { isRunKey } from "../game/progress";

type State = { hasCrashed: boolean };

/**
 * The last line of defence: if drawing the game throws, a plain screen with
 * a way out replaces the blank page React would otherwise leave.
 */
export class CrashScreen extends Component<{ children: ReactNode }, State> {
  state: State = { hasCrashed: false };

  static getDerivedStateFromError(): State {
    return { hasCrashed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack);
    reportError(error);
  }

  render() {
    if (!this.state.hasCrashed) return this.props.children;
    return (
      <main className="crash">
        <div className="card crash-card" role="alert">
          <h1 className="crash-title">Houston, we have a problem.</h1>
          <p className="note">
            Something went wrong drawing the game. Reloading usually fixes it.
            If it keeps happening, start the run over: your streak and past
            results are kept.
          </p>
          <div className="row">
            <button
              className="fire"
              type="button"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
            <button
              className="ghost"
              type="button"
              onClick={() => {
                // Today's run and any replays, so one saved in a shape the
                // game can't draw stops crashing it. Finished launches,
                // streaks and the sound setting are kept.
                removeStorage(isRunKey);
                window.location.reload();
              }}
            >
              Start the run over
            </button>
          </div>
        </div>
      </main>
    );
  }
}
