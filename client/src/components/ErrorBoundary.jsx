import { Component } from "react";
import {
  FRIENDLY_GENERIC_MESSAGE,
  FRIENDLY_GENERIC_TITLE,
  logDevError,
} from "../utils/errors.js";

/**
 * Global React error boundary displaying a friendly fallback UI on render crashes.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    logDevError("Unhandled React error", { error, errorInfo });
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="app-shell">
          <header className="topbar">
            <div className="topbar-inner">
              <div className="brand-btn" style={{ cursor: "default" }}>
                <span className="brand-badge">CN</span>
                <span className="brand-text">CampusNotes</span>
              </div>
            </div>
          </header>
          <main className="container">
            <section className="card empty-state" role="alert">
              <h1 className="status-title">{FRIENDLY_GENERIC_TITLE}</h1>
              <p className="status-text" style={{ marginTop: "6px" }}>
                {FRIENDLY_GENERIC_MESSAGE}
              </p>
              <div style={{ marginTop: "16px" }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={this.handleReload}
                >
                  Reload
                </button>
              </div>
            </section>
          </main>
        </div>
      );
    }

    return this.props.children;
  }
}
