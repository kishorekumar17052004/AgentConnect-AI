import { Component } from 'react';
import { StateBanner } from './StateBanner.jsx';

/**
 * Catch chunk-loading or unexpected rendering errors inside lazy-loaded routes.
 */
export class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: null };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'Failed to load view'
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <StateBanner
          variant="error"
          title="Unable to render view"
          message={this.state.message}
          action={
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-coral rounded-md px-3 py-1.5 text-xs"
            >
              Reload Page
            </button>
          }
        />
      );
    }

    return this.props.children;
  }
}
