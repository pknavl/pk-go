import { Component, ReactNode } from "react";
import { errorMessage } from "../lib/format";
import { Button } from "./catalyst/button";
import { ErrorNotice } from "./ui";

/**
 * Keeps a failure in one page from blanking the whole app. It also covers a page that can't be
 * downloaded, such as after a new release replaces the files an open tab knows about.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: string }> {
  override state = { error: "" };

  static getDerivedStateFromError(error: unknown) {
    return { error: errorMessage(error) };
  }

  override render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <>
        <ErrorNotice message={`This page couldn't be shown. ${this.state.error}`} />
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </>
    );
  }
}
