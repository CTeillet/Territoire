"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LogOut, Printer } from "lucide-react";
import { canSeePage, moreSections } from "@/components/navigation-items";
import ChangePasswordDialog from "@/components/change-password-dialog";
import { PageContainer, PageHeader } from "@/components/shared/page-layout";
import {
  ListButtonRow,
  ListGroup,
  ListLinkRow,
} from "@/components/shared/list-group";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useAccountActions } from "@/hooks/use-account-actions";
import { useAuth } from "@/hooks/use-auth";
import { isNativeApp, openNativePrinterSettings } from "@/lib/native-app";
import { canManageAssignments } from "@/models/role";

/**
 * Onglet « Plus » du téléphone, comme sur iPhone : les rubriques absentes de la barre d'onglets, l'imprimante
 * d'étiquettes de l'app iOS et le compte (mot de passe, déconnexion), qui étaient dans le menu latéral.
 */
export default function MorePage() {
  const router = useRouter();
  const { isAuthenticated, user } = useAuth();
  const { signOut, passwordChanged } = useAccountActions();
  const [passwordOpen, setPasswordOpen] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) router.push("/login");
  }, [isAuthenticated, router]);

  if (!user) return null;

  return (
    <PageContainer className="mx-auto max-w-2xl">
      <PageHeader title="Plus" />

      {moreSections.map((section) => (
        <ListGroup key={section.title} title={section.title}>
          {section.items
            .filter((item) => canSeePage(item.url, user.role))
            .map((item) => (
              <ListLinkRow
                key={item.url}
                href={item.url}
                icon={item.icon}
                label={item.title}
              />
            ))}
        </ListGroup>
      ))}

      {isNativeApp() && canManageAssignments(user.role) && (
        <ListGroup title="App TMS">
          <ListButtonRow
            icon={Printer}
            label="Imprimante d'étiquettes"
            onClick={openNativePrinterSettings}
          />
        </ListGroup>
      )}

      <ListGroup title="Compte">
        <li className="flex items-center gap-3 px-4 py-3">
          <Avatar className="size-10 rounded-lg">
            <AvatarFallback className="rounded-lg">
              {user.username.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-semibold">{user.username}</p>
            <p className="truncate text-muted-foreground">{user.email}</p>
          </div>
        </li>
        <ListButtonRow
          icon={KeyRound}
          label="Changer mon mot de passe"
          onClick={() => setPasswordOpen(true)}
        />
        <ListButtonRow
          icon={LogOut}
          label="Se déconnecter"
          destructive
          onClick={signOut}
        />
      </ListGroup>

      <ChangePasswordDialog
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        onChanged={passwordChanged}
      />
    </PageContainer>
  );
}
