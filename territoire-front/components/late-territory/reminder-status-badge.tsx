import React from "react";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";

interface ReminderStatusBadgeProps {
  // Dernier rappel pendant l'attribution en cours
  lastReminder: string | null;
  // Rappel trop récent pour en refaire un
  isRecent: boolean;
}

export function ReminderStatusBadge({
  lastReminder,
  isRecent,
}: ReminderStatusBadgeProps) {
  if (!lastReminder) return <Badge variant="warning">Pas de rappel</Badge>;
  const date = format(parseISO(lastReminder), "dd MMM yyyy", { locale: fr });
  return isRecent ? (
    <Badge variant="success">Rappelé le {date}</Badge>
  ) : (
    <Badge variant="warning">À relancer · rappelé le {date}</Badge>
  );
}
