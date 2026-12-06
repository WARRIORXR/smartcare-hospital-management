/**
 * src/components/common/ErrorBoundary.jsx
 * ---------------------------------------
 * Stops a render error on one page from blanking the whole app.
 */

import React from 'react';
import { Link } from 'react-router-dom';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Page crashed:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page py-16">
        <div className="card mx-auto max-w-md p-6 text-center">
          <h1 className="text-lg font-semibold text-ink">This page hit an error</h1>
          <p className="mt-2 text-sm text-muted">Nothing was saved. Reload the page to try again.</p>
          <div className="mt-5 flex justify-center gap-2">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Reload page
            </button>
            <Link to="/" className="btn btn-secondary">Go to home</Link>
          </div>
        </div>
      </div>
    );
  }
}
