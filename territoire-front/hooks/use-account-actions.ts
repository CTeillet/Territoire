"use client";

import { useDispatch } from "react-redux";
import { useRouter } from "next/navigation";
import { logout } from "@/store/slices/auth-slice";
import { logoutRequest } from "@/utils/auth-fetch";

/** Déconnexion et suite d'un changement de mot de passe : menu du compte (barre latérale) et page « Plus ». */
export function useAccountActions() {
  const dispatch = useDispatch();
  const router = useRouter();

  const signOut = async () => {
    // Révoque les jetons côté serveur et supprime le cookie de refresh HttpOnly
    await logoutRequest();
    dispatch(logout());
    router.push("/login"); // Redirection après déconnexion
  };

  const passwordChanged = () => {
    // Les jetons ont été révoqués côté serveur : on nettoie la session locale
    dispatch(logout());
    router.push("/login");
  };

  return { signOut, passwordChanged };
}
