"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Person } from "@/models/person";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { PhoneInput } from "@/components/ui/phone-input";

type CreatePersonDialogProps = {
  onCreate: (person: Person) => Promise<void>;
  isLoading: boolean;
};

const createPersonSchema = z.object({
  // Des espaces seuls ne font pas un nom (refusé aussi par le serveur)
  firstName: z.string().trim().min(1, "Le prénom est requis"),
  lastName: z.string().trim().min(1, "Le nom est requis"),
  email: z.string().email("Email invalide").optional().or(z.literal("")),
  phoneNumber: z.string().optional().or(z.literal("")),
});

type CreatePersonForm = z.infer<typeof createPersonSchema>;

const CreatePersonDialog: React.FC<CreatePersonDialogProps> = ({
  onCreate,
  isLoading,
}) => {
  const [dialogOpen, setDialogOpen] = useState(false);

  const form = useForm<CreatePersonForm>({
    resolver: zodResolver(createPersonSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      phoneNumber: "",
    },
  });

  const handleSubmit = async (data: CreatePersonForm) => {
    try {
      await onCreate({
        id: null,
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        email: data.email?.trim() || undefined,
        phoneNumber: data.phoneNumber?.trim() || undefined,
      });

      toast.success("La personne a bien été ajoutée !");
      form.reset();
      setDialogOpen(false);
    } catch (error) {
      console.error(error);
      // Motif du serveur s'il y en a un (ex. « Le nom est requis »)
      toast.error(
        typeof error === "string"
          ? error
          : "Échec de l'ajout de la personne. Veuillez réessayer."
      );
    }
  };

  return (
    <Dialog
      open={dialogOpen}
      onOpenChange={(open) => {
        // Fermée sans enregistrer (modifications abandonnées) : rouverte, elle repart de zéro
        if (!open) form.reset();
        setDialogOpen(open);
      }}
      hasUnsavedChanges={form.formState.isDirty}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden="true" />
          Ajouter une personne
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Créer une nouvelle personne</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="firstName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Prénom</FormLabel>
                  <FormControl>
                    <Input placeholder="Prénom *" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="lastName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nom</FormLabel>
                  <FormControl>
                    <Input placeholder="Nom *" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Email (optionnel)"
                      type="email"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Sera utilisé pour contacter la personne.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="phoneNumber"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Téléphone</FormLabel>
                  <FormControl>
                    <PhoneInput
                      value={field.value}
                      onChange={(val) => field.onChange(val)}
                      placeholder="Téléphone (optionnel)"
                      defaultCountry="FR"
                    />
                  </FormControl>
                  <FormDescription>
                    Choisissez l&#39;indicatif du pays puis saisissez le numéro.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Annuler
                </Button>
              </DialogClose>
              <Button type="submit" disabled={isLoading}>
                {isLoading ? "Ajout en cours..." : "Ajouter la personne"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default CreatePersonDialog;
