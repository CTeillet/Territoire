import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Fenêtre de formulaire type : un champ, Annuler et Ajouter ; « modifiée » dès que le champ est rempli. */
function PersonForm({
  onOpenChange,
}: {
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setName("");
        setOpen(next);
        onOpenChange?.(next);
      }}
      hasUnsavedChanges={name !== ""}
    >
      <DialogTrigger asChild>
        <Button>Ouvrir</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvelle personne</DialogTitle>
          <DialogDescription>Ajouter une personne.</DialogDescription>
        </DialogHeader>
        <p>Contenu de la fenêtre</p>
        <Label htmlFor="name">Nom</Label>
        <Input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Annuler</Button>
          </DialogClose>
          <Button>Ajouter</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Largeur de téléphone (volet) ou d'ordinateur (fenêtre centrée). */
function setPhone(matches: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

// Horloge des événements : la vitesse du geste en dépend
let clock = 1000;
function pointer(
  target: Element,
  type: string,
  clientY: number,
  elapsed: number
) {
  clock += elapsed;
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientY,
    pointerId: 1,
    button: 0,
  });
  Object.defineProperty(event, "timeStamp", { value: clock });
  fireEvent(target, event);
}

/** Glisse de `distance` px vers le bas depuis `target`, en 4 mouvements espacés de `stepMs`. */
function drag(target: Element, distance: number, stepMs = 30) {
  pointer(target, "pointerdown", 100, 0);
  for (let step = 1; step <= 4; step++) {
    pointer(target, "pointermove", 100 + (distance * step) / 4, stepMs);
  }
  pointer(target, "pointerup", 100 + distance, 10);
}

// La fenêtre reste dans la page (masquée aux lecteurs d'écran) pendant la demande de confirmation
const sheet = () => screen.getByRole("dialog", { hidden: true });
const handle = () =>
  document.querySelector('[data-slot="dialog-handle"]') as HTMLElement;
const overlay = () =>
  document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement;

async function openForm(onOpenChange?: (open: boolean) => void) {
  render(<PersonForm onOpenChange={onOpenChange} />);
  await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
  return sheet();
}

describe("Fenêtre (Dialog)", () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    // Hauteur du volet (jsdom ne fait pas de mise en page)
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  describe("sur téléphone : volet qui monte du bas", () => {
    beforeEach(() => setPhone(true));

    it("a une poignée et se ferme quand on la glisse vers le bas", async () => {
      const onOpenChange = vi.fn();
      await openForm(onOpenChange);

      expect(handle()).toHaveAttribute("aria-hidden", "true");
      drag(handle(), 300);

      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      );
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });

    it("suit le doigt depuis l'en-tête, et le fond s'éclaircit", async () => {
      await openForm();

      const title = screen.getByText("Nouvelle personne");
      pointer(title, "pointerdown", 100, 0);
      pointer(title, "pointermove", 220, 200);

      expect(sheet().style.transform).toBe("translateY(120px)");
      expect(overlay().style.opacity).toBe("0.8");
      // Vers le haut, il ne dépasse pas sa hauteur
      pointer(title, "pointermove", 40, 200);
      expect(sheet().style.transform).toBe("");
      pointer(title, "pointerup", 40, 10);
    });

    it("remonte s'il n'a pas assez descendu, lentement", async () => {
      await openForm();

      drag(screen.getByText("Nouvelle personne"), 100, 300);

      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(sheet().style.transform).toBe("");
      expect(overlay().style.opacity).toBe("");
    });

    it("se ferme sur un coup de doigt rapide, même court", async () => {
      await openForm();

      drag(handle(), 60, 10);

      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      );
    });

    it("laisse défiler le contenu : seuls la poignée et l'en-tête le déplacent", async () => {
      await openForm();

      drag(screen.getByText("Contenu de la fenêtre"), 300);
      drag(screen.getByLabelText("Nom"), 300);

      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(sheet().style.transform).toBe("");
    });

    it("remonte si le geste est interrompu", async () => {
      await openForm();

      pointer(handle(), "pointerdown", 100, 0);
      pointer(handle(), "pointermove", 400, 20);
      pointer(handle(), "pointercancel", 400, 10);

      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(sheet().style.transform).toBe("");
    });

    describe("au-dessus du clavier", () => {
      class FakeViewport extends EventTarget {
        height = 844;
        offsetTop = 0;
        scale = 1;
      }
      let viewport: FakeViewport;
      const originalHeight = window.innerHeight;

      beforeEach(() => {
        viewport = new FakeViewport();
        Object.defineProperty(window, "visualViewport", {
          configurable: true,
          value: viewport,
        });
        window.innerHeight = 844;
      });

      afterEach(() => {
        delete (window as { visualViewport?: unknown }).visualViewport;
        window.innerHeight = originalHeight;
      });

      const resizeViewport = (height: number) =>
        act(() => {
          viewport.height = height;
          viewport.dispatchEvent(new Event("resize"));
        });

      it("se pose sur le clavier et garde le champ actif visible", async () => {
        await openForm();
        const field = screen.getByLabelText("Nom");
        field.focus();
        // Volet de 100 à 508 px une fois posé sur le clavier, champ en bas (560-600) : sous le bord
        Object.defineProperty(sheet(), "scrollTop", {
          value: 0,
          writable: true,
        });
        vi.spyOn(sheet(), "getBoundingClientRect").mockReturnValue({
          top: 100,
          bottom: 508,
        } as DOMRect);
        vi.spyOn(field, "getBoundingClientRect").mockReturnValue({
          top: 560,
          bottom: 600,
        } as DOMRect);

        resizeViewport(508);

        expect(sheet().style.getPropertyValue("--keyboard-inset")).toBe(
          "336px"
        );
        expect(sheet().style.getPropertyValue("--visible-height")).toBe(
          "508px"
        );
        expect(sheet()).toHaveAttribute("data-keyboard");
        expect(sheet().scrollTop).toBe(600 - 508 + 16);

        // Clavier fermé : le volet redescend en bas de l'écran
        resizeViewport(844);
        expect(sheet().style.getPropertyValue("--keyboard-inset")).toBe("");
        expect(sheet()).not.toHaveAttribute("data-keyboard");
      });

      it("ramène aussi un champ passé au-dessus du bord", async () => {
        await openForm();
        const field = screen.getByLabelText("Nom");
        field.focus();
        Object.defineProperty(sheet(), "scrollTop", {
          value: 200,
          writable: true,
        });
        vi.spyOn(sheet(), "getBoundingClientRect").mockReturnValue({
          top: 100,
          bottom: 508,
        } as DOMRect);
        vi.spyOn(field, "getBoundingClientRect").mockReturnValue({
          top: 60,
          bottom: 100,
        } as DOMRect);

        resizeViewport(508);

        expect(sheet().scrollTop).toBe(200 - (100 + 16 - 60));
      });

      it("ne bouge pas sur ordinateur", async () => {
        setPhone(false);
        await openForm();

        resizeViewport(508);

        expect(sheet().style.getPropertyValue("--keyboard-inset")).toBe("");
        expect(sheet()).not.toHaveAttribute("data-keyboard");
      });
    });
  });

  describe("sur ordinateur : fenêtre centrée", () => {
    beforeEach(() => setPhone(false));

    it("ne se glisse pas", async () => {
      await openForm();

      drag(screen.getByText("Nouvelle personne"), 300);

      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(sheet().style.transform).toBe("");
    });

    it("se ferme par la croix, sans état géré par le parent", async () => {
      render(
        <Dialog>
          <DialogTrigger asChild>
            <Button>Détails</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>Détails</DialogTitle>
          </DialogContent>
        </Dialog>
      );

      await userEvent.click(screen.getByRole("button", { name: "Détails" }));
      await userEvent.click(
        within(sheet()).getByRole("button", { name: "Fermer" })
      );

      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      );
    });
  });

  describe("modifications non enregistrées", () => {
    it("se ferme sans rien demander tant que rien n'est saisi", async () => {
      setPhone(false);
      const onOpenChange = vi.fn();
      await openForm(onOpenChange);

      await userEvent.click(screen.getByRole("button", { name: "Annuler" }));

      expect(onOpenChange).toHaveBeenLastCalledWith(false);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("glissé vers le bas, le volet remonte et demande confirmation", async () => {
      setPhone(true);
      const onOpenChange = vi.fn();
      await openForm(onOpenChange);
      await userEvent.type(screen.getByLabelText("Nom"), "Anne");

      drag(handle(), 300);

      const confirm = await screen.findByRole("alertdialog", {
        name: "Abandonner les modifications ?",
      });
      expect(sheet().style.transform).toBe("");
      expect(onOpenChange).not.toHaveBeenCalledWith(false);

      // Continuer : la saisie est intacte
      await userEvent.click(
        within(confirm).getByRole("button", { name: "Continuer la saisie" })
      );
      await waitFor(() =>
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      );
      expect(screen.getByLabelText("Nom")).toHaveValue("Anne");
    });

    it.each([
      [
        "Annuler",
        () => userEvent.click(screen.getByRole("button", { name: "Annuler" })),
      ],
      [
        "la croix",
        () => userEvent.click(screen.getByRole("button", { name: "Fermer" })),
      ],
      ["Échap", () => userEvent.keyboard("{Escape}")],
    ])("%s demande avant d'abandonner la saisie", async (_, close) => {
      setPhone(false);
      const onOpenChange = vi.fn();
      await openForm(onOpenChange);
      await userEvent.type(screen.getByLabelText("Nom"), "Anne");

      await close();
      const confirm = await screen.findByRole("alertdialog");
      expect(sheet()).toBeInTheDocument();

      await userEvent.click(
        within(confirm).getByRole("button", { name: "Abandonner" })
      );

      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      );
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });
  });
});
