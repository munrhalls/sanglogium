"use client";

import { createContext, useContext } from "react";

interface NavContextValue {
  closeMenu: () => void;
  /** Set where the open menu is its own history entry: a link replaces that entry, so Back never returns to the menu. */
  replaceHistory?: boolean;
}

export const NavContext = createContext<NavContextValue>({ closeMenu: () => {} });

export const useNavContext = () => useContext(NavContext);
