"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useBottomSheet } from "@/hooks/use-bottom-sheet";

/** Fermeture demandée par la fenêtre elle-même (glissement du volet) ; faux si elle reste ouverte. */
const DialogCloseRequestContext = React.createContext<() => boolean>(
  () => false
);

/**
 * Fenêtre (formulaire, choix, détail). Sur ordinateur elle s'ouvre au centre de l'écran ; sur téléphone c'est un
 * volet qui monte du bas, comme sur iPhone (cf. DialogContent). Les confirmations courtes restent des AlertDialog.
 *
 * `hasUnsavedChanges` : la fenêtre ne se ferme plus seule (glissement, toucher du fond, Échap, Annuler, croix) ;
 * on demande d'abord s'il faut abandonner les modifications. Le parent la ferme toujours librement (après
 * l'enregistrement par exemple).
 */
function Dialog({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  hasUnsavedChanges = false,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root> & {
  hasUnsavedChanges?: boolean;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const [confirmingDiscard, setConfirmingDiscard] = React.useState(false);
  const open = openProp ?? uncontrolledOpen;

  const setOpen = (next: boolean) => {
    if (openProp === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  const requestClose = () => {
    if (hasUnsavedChanges) {
      setConfirmingDiscard(true);
      return false;
    }
    setOpen(false);
    return true;
  };

  return (
    <DialogCloseRequestContext.Provider value={requestClose}>
      <DialogPrimitive.Root
        data-slot="dialog"
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : requestClose())}
        {...props}
      >
        {children}
      </DialogPrimitive.Root>
      <AlertDialog open={confirmingDiscard} onOpenChange={setConfirmingDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Abandonner les modifications ?</AlertDialogTitle>
            <AlertDialogDescription>
              Ce qui a été saisi dans cette fenêtre ne sera pas enregistré.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuer la saisie</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => setOpen(false)}
            >
              Abandonner
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DialogCloseRequestContext.Provider>
  );
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className
      )}
      {...props}
    />
  );
}

/** Ordinateur : fenêtre au centre de l'écran, qui apparaît en fondu. */
const centeredClasses =
  "md:top-[50%] md:left-[50%] md:max-w-lg md:translate-x-[-50%] md:translate-y-[-50%] md:rounded-lg md:duration-200 md:data-[state=closed]:fade-out-0 md:data-[state=closed]:zoom-out-95 md:data-[state=open]:fade-in-0 md:data-[state=open]:zoom-in-95";

/**
 * Téléphone : volet pleine largeur posé en bas de l'écran (au-dessus de la barre d'onglets), coins hauts arrondis,
 * qui monte du bas. Il s'arrête sous la barre d'état, défile s'il est plus haut, garde la marge du trait d'accueil
 * et se pose sur le clavier (variables fixées par useBottomSheet).
 */
const sheetClasses =
  "[--keyboard-inset:0px] max-md:inset-x-0 max-md:bottom-(--keyboard-inset) max-md:max-h-[calc(var(--visible-height,100dvh)-env(safe-area-inset-top)-0.75rem)] max-md:overflow-y-auto max-md:overscroll-contain max-md:rounded-t-2xl max-md:border-x-0 max-md:border-b-0 max-md:pt-8 max-md:pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-md:duration-300 max-md:ease-[cubic-bezier(0.32,0.72,0,1)] max-md:data-keyboard:pb-6 max-md:data-[state=closed]:slide-out-to-bottom max-md:data-[state=open]:slide-in-from-bottom";

/**
 * Contenu de la fenêtre. Les classes de taille passées ici (`md:max-w-2xl`…) ne valent que sur ordinateur : sur
 * téléphone, le volet prend toute la largeur. Sa poignée et son en-tête (DialogHeader) servent à le glisser vers
 * le bas pour le fermer.
 */
function DialogContent({
  className,
  children,
  showCloseButton = true,
  ref,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
}) {
  const requestClose = React.useContext(DialogCloseRequestContext);
  const { sheetRef, overlayRef, dragHandlers } = useBottomSheet(requestClose);
  const contentRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
      return sheetRef(node);
    },
    [ref, sheetRef]
  );

  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay ref={overlayRef} />
      <DialogPrimitive.Content
        ref={contentRef}
        data-slot="dialog-content"
        className={cn(
          "fixed z-50 grid w-full gap-4 border bg-background p-6 shadow-lg outline-none data-[state=closed]:animate-out data-[state=open]:animate-in",
          centeredClasses,
          sheetClasses,
          className
        )}
        onPointerDown={(event) => {
          onPointerDown?.(event);
          dragHandlers.onPointerDown(event);
        }}
        onPointerMove={(event) => {
          onPointerMove?.(event);
          dragHandlers.onPointerMove(event);
        }}
        onPointerUp={(event) => {
          onPointerUp?.(event);
          dragHandlers.onPointerUp(event);
        }}
        onPointerCancel={(event) => {
          onPointerCancel?.(event);
          dragHandlers.onPointerCancel(event);
        }}
        {...props}
      >
        <div
          data-slot="dialog-handle"
          aria-hidden="true"
          className="absolute inset-x-0 top-0 flex h-7 touch-none justify-center pt-2 select-none md:hidden"
        >
          <span className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        </div>
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <XIcon />
            <span className="sr-only">Fermer</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

/** En-tête : titre centré sur téléphone (comme une barre de navigation iOS), et prise pour glisser le volet. */
function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn(
        "flex flex-col gap-2 text-center max-md:touch-none max-md:select-none md:text-left",
        className
      )}
      {...props}
    />
  );
}

/**
 * Boutons de la fenêtre, dans l'ordre Annuler puis validation. Ordinateur : alignés à droite. Téléphone : sur
 * toute la largeur, Annuler à gauche et la validation à droite (un troisième bouton passe à la ligne).
 */
function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex gap-2 max-md:flex-wrap max-md:*:flex-auto md:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Fermer</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
