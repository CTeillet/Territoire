"use client";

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
import { RefreshCcw, Plus } from "lucide-react";
import { generatePassword, PASSWORD_MIN_LENGTH } from "@/utils/password";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { RegisterRequest } from "@/models/registerRequest";
import { RoleSchema } from "@/models/role";
import { useState } from "react";

type CreateUserDialogProps = {
  onCreate: (user: RegisterRequest) => void;
};

const formSchema = z.object({
  username: z.string().min(1, "Nom requis"),
  email: z.string().email("Email invalide"),
  role: RoleSchema,
  password: z
    .string()
    .min(
      PASSWORD_MIN_LENGTH,
      `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`
    )
    .max(128, "Le mot de passe doit contenir au plus 128 caractères"),
});

/** Formulaire vide, avec un mot de passe neuf. */
const newUserValues = (): z.infer<typeof formSchema> => ({
  username: "",
  email: "",
  role: "UTILISATEUR",
  password: generatePassword(),
});

const CreateUserDialog = ({ onCreate }: CreateUserDialogProps) => {
  const [open, setOpen] = useState(false);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: newUserValues(),
  });

  const handleSubmit = (values: z.infer<typeof formSchema>) => {
    onCreate(values);
    form.reset(newUserValues());
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Fermée sans enregistrer (modifications abandonnées) : rouverte, elle repart de zéro
        if (!next) form.reset(newUserValues());
        setOpen(next);
      }}
      hasUnsavedChanges={form.formState.isDirty}
    >
      <DialogTrigger asChild>
        <Button className="max-md:h-11 max-md:w-full">
          <Plus />
          Ajouter un utilisateur
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Créer un nouvel utilisateur</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nom</FormLabel>
                  <FormControl>
                    <Input placeholder="Prénom / Nom" {...field} />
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
                    <Input type="email" placeholder="Email" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="role"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Rôle</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    value={field.value}
                    defaultValue={field.value}
                  >
                    <FormControl>
                      <SelectTrigger className="w-40">
                        <SelectValue placeholder="Sélectionner un rôle" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="UTILISATEUR">Utilisateur</SelectItem>
                      <SelectItem value="GESTIONNAIRE">Gestionnaire</SelectItem>
                      <SelectItem value="SUPERVISEUR">Superviseur</SelectItem>
                      <SelectItem value="ADMIN">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Mot de passe</FormLabel>
                  <div className="flex items-center">
                    <FormControl>
                      <Input {...field} readOnly />
                    </FormControl>
                    <Button
                      type="button"
                      onClick={() =>
                        form.setValue("password", generatePassword())
                      }
                      className="ml-2"
                      aria-label="Générer un nouveau mot de passe"
                    >
                      <RefreshCcw />
                    </Button>
                  </div>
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
              <Button type="submit">Créer</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateUserDialog;
