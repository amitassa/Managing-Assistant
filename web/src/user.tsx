import { createContext, useContext, type ReactNode } from "react";
import type { CurrentUser } from "./api";

// The app's only Context. Justified because the read-only decision is per-object, not global:
// a manager of section A looking at the dashboard sees rows from A and B mixed together, so a
// single `canEdit` prop would be wrong, and threading the user through ~12 component chains is
// worse than these few lines. Everything else stays props.
const UserContext = createContext<CurrentUser | null>(null);

export function UserProvider({ user, children }: { user: CurrentUser; children: ReactNode }) {
  return <UserContext.Provider value={user}>{children}</UserContext.Provider>;
}

// Only ever rendered inside the provider — App shows the login screen until it has a user.
export function useUser(): CurrentUser {
  const user = useContext(UserContext);
  if (!user) throw new Error("useUser נקרא מחוץ ל-UserProvider");
  return user;
}
