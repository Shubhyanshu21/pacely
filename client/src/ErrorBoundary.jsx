import { Component } from "react";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("UI crash caught:", error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="auth">
          <div className="card authc ctr">
            <h1>Something went wrong</h1>
            <p className="mut">An unexpected error occurred in the interface. Your saved notes and progress are safe.</p>
            <div className="row" style={{ justifyContent: "center", marginTop: 18 }}>
              <button className="b" onClick={() => window.location.reload()}>Reload Pacely</button>
              <button className="gh" onClick={() => this.setState({ error: null })}>Try again</button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
