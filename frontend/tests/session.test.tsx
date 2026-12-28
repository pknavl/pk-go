import "./support/mocks";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Hub } from "aws-amplify/utils";
import { beforeEach, describe, expect, it } from "vitest";
import apiMock from "./support/apiMock";
import authMock from "./support/authMock";
import { grant, heading, renderApp, resetMocks, signedOut, signInAs } from "./support/render";

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function openSignIn() {
  signedOut();
  renderApp();
  await heading("Sign in to your account");
}

describe("sign in and session", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
  });

  it("restores an existing session instead of showing the sign-in form", async () => {
    renderApp();

    expect(await heading("Welcome, Alex Organizer")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign In" })).not.toBeInTheDocument();
  });

  it("starts with empty credentials and a logo placeholder", async () => {
    await openSignIn();

    expect(screen.getByLabelText("Email")).toHaveValue("");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByRole("img", { name: "Logo placeholder" })).toBeInTheDocument();
  });

  it("signs in with the password form", async () => {
    await openSignIn();
    type("Email", "organizer@example.org");
    type("Password", "secret");
    fireEvent.submit(screen.getByLabelText("Password").closest("form")!);

    expect(await heading("Welcome, Alex Organizer")).toBeInTheDocument();
    expect(authMock.loginWithPassword).toHaveBeenCalledWith({
      username: "organizer@example.org",
      password: "secret"
    });
    expect(authMock.loginWithEmailOtp).not.toHaveBeenCalled();
  });

  it("shows why sign in failed", async () => {
    authMock.loginWithPassword.mockRejectedValueOnce(new Error("Incorrect username or password."));
    await openSignIn();
    type("Email", "organizer@example.org");
    type("Password", "wrong");
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect username or password.");
  });

  const named = (name: string) => Object.assign(new Error("User does not exist."), { name });

  it.each(["UserNotFoundException", "NotAuthorizedException", "PasswordResetRequiredException"])(
    "answers %s the same way as a wrong password",
    async (name) => {
      authMock.loginWithPassword.mockRejectedValueOnce(named(name));
      await openSignIn();
      type("Email", "nobody@example.org");
      type("Password", "wrong");
      fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password.");
    }
  );

  it.each(["Email Me a Code", "Create or Reset Password"])(
    "does not reveal an unknown address through %s",
    async (button) => {
      authMock.loginWithEmailOtp.mockRejectedValueOnce(named("UserNotFoundException"));
      authMock.requestPasswordReset.mockRejectedValueOnce(named("UserNotFoundException"));
      await openSignIn();
      type("Email", "nobody@example.org");
      fireEvent.click(screen.getByRole("button", { name: button }));

      await screen.findByLabelText("Email code");
      expect(screen.getByRole("status")).toHaveTextContent("If an account exists for");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    }
  );

  it("supports email-code sign in", async () => {
    await openSignIn();
    type("Email", "organizer@example.org");
    fireEvent.click(screen.getByRole("button", { name: "Email Me a Code" }));
    await screen.findByLabelText("Email code");
    type("Email code", "123456");
    fireEvent.click(screen.getByRole("button", { name: "Confirm Code" }));

    expect(await heading("Welcome, Alex Organizer")).toBeInTheDocument();
    expect(authMock.loginWithEmailOtp).toHaveBeenCalledWith({ username: "organizer@example.org" });
    expect(authMock.confirmEmailOtp).toHaveBeenCalledWith({ code: "123456" });
  });

  it("completes a required new password", async () => {
    authMock.loginWithPassword.mockResolvedValueOnce({
      nextStep: { kind: "new_password_required" }
    });
    await openSignIn();
    type("Email", "organizer@example.org");
    type("Password", "temporary");
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));
    await screen.findByLabelText("New password");
    type("New password", "StrongPass123");
    fireEvent.click(screen.getByRole("button", { name: "Set New Password" }));

    expect(await heading("Welcome, Alex Organizer")).toBeInTheDocument();
    expect(authMock.completeNewPassword).toHaveBeenCalledWith({ password: "StrongPass123" });
  });

  it("creates or resets a password from the sign-in page", async () => {
    await openSignIn();
    type("Email", "organizer@example.org");
    fireEvent.click(screen.getByRole("button", { name: "Create or Reset Password" }));
    await screen.findByLabelText("Email code");
    type("Email code", "654321");
    type("New password", "StrongPass123");
    fireEvent.click(screen.getByRole("button", { name: "Save Password" }));

    await screen.findByText(/Password saved/);
    expect(authMock.requestPasswordReset).toHaveBeenCalledWith({
      username: "organizer@example.org"
    });
    expect(authMock.confirmPasswordReset).toHaveBeenCalledWith({
      username: "organizer@example.org",
      code: "654321",
      password: "StrongPass123"
    });
  });

  it("signs out from the account menu", async () => {
    renderApp();
    await heading("Welcome, Alex Organizer");
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Sign Out" }));

    expect(await heading("Sign in to your account")).toBeInTheDocument();
    expect(authMock.logout).toHaveBeenCalled();
  });

  it("signs out when the session can no longer be refreshed", async () => {
    renderApp();
    await heading("Welcome, Alex Organizer");
    const failRefresh = (name: string) =>
      act(() => {
        Hub.dispatch("auth", {
          event: "tokenRefresh_failure",
          data: { error: Object.assign(new Error(name), { name }) }
        });
      });

    failRefresh("NetworkError");
    expect(screen.getByRole("button", { name: "Account menu" })).toBeInTheDocument();

    failRefresh("NotAuthorizedException");
    expect(await heading("Sign in to your account")).toBeInTheDocument();
    expect(screen.getByText("Your session expired; sign in again")).toBeInTheDocument();
  });

  it("offers a retry when the account cannot be loaded", async () => {
    apiMock.getMe.mockRejectedValueOnce(new Error("Service unavailable"));
    renderApp();

    expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(apiMock.getMe).toHaveBeenCalledTimes(2));
    expect(await heading("Welcome, Alex Organizer")).toBeInTheDocument();
  });

  it("returns to sign-in when the API reports the session revoked", async () => {
    renderApp();
    await heading("Welcome, Alex Organizer");

    act(() => void window.dispatchEvent(new Event("pkgo:session-revoked")));

    expect(await heading("Sign in to your account")).toBeInTheDocument();
    expect(screen.getByText("You've been signed out; sign in again")).toBeInTheDocument();
    expect(authMock.logout).toHaveBeenCalled();
  });
});
