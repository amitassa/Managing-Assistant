import { describe, test, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LoginScreen } from "../src/components/screens/LoginScreen";
import { api } from "../src/api";

// The documented scope decision is that component tests are deferred. This is the one
// exception: LoginScreen is the only screen whose breaking locks every user out of the entire
// app, with no way in from the UI.
//
// fireEvent rather than @testing-library/user-event — the latter would be a new dependency for
// two form fields and a click, which fireEvent already covers.
function fillAndSubmit(username: string, password: string) {
  fireEvent.change(screen.getByLabelText("שם משתמש"), { target: { value: username } });
  fireEvent.change(screen.getByLabelText("סיסמה"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "כניסה" }));
}

describe("LoginScreen", () => {
  afterEach(() => vi.restoreAllMocks());

  test("hands the logged-in user up to the caller", async () => {
    const user = { id: 1, username: "amit", isAdmin: true, sections: [] };
    const login = vi.spyOn(api, "login").mockResolvedValue(user);
    const onLoggedIn = vi.fn();

    render(<LoginScreen onLoggedIn={onLoggedIn} />);
    fillAndSubmit("amit", "password123");

    await waitFor(() => expect(onLoggedIn).toHaveBeenCalledWith(user));
    expect(login).toHaveBeenCalledWith("amit", "password123");
  });

  // A failed login that silently did nothing would look identical to a hung app.
  test("shows the server's message and stays usable when the credentials are wrong", async () => {
    vi.spyOn(api, "login").mockRejectedValue(new Error("שם משתמש או סיסמה שגויים"));
    const onLoggedIn = vi.fn();

    render(<LoginScreen onLoggedIn={onLoggedIn} />);
    fillAndSubmit("amit", "wrong-password");

    expect(await screen.findByText("שם משתמש או סיסמה שגויים")).toBeInTheDocument();
    expect(onLoggedIn).not.toHaveBeenCalled();
    // The button must not be stuck on "מתחבר..." — a second attempt has to be possible.
    expect(screen.getByRole("button", { name: "כניסה" })).toBeEnabled();
  });
});
