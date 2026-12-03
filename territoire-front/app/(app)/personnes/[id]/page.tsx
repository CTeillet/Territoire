"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useLeavePage } from "@/hooks/use-back-navigation";
import { useDispatch, useSelector } from "react-redux";
import { RootState, AppDispatch } from "@/store/store";
import { fetchPersons, updatePerson } from "@/store/slices/person-slice";
import { Person } from "@/models/person";
import PersonEditForm from "@/components/person/person-edit-form";
import PersonDetails from "@/components/person/person-details";
import PersonActions from "@/components/person/person-actions";
import PersonAccessCard from "@/components/person/person-access-card";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";
import {
  LoadingState,
  PageContainer,
  PageHeader,
} from "@/components/shared/page-layout";
import { AuditLogCard } from "@/components/shared/audit-log";

const PersonDetail = () => {
  const { id } = useParams();
  const dispatch = useDispatch<AppDispatch>();
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const leavePage = useLeavePage();

  // Toujours exécuter les hooks Redux avant tout conditionnement
  const persons = useSelector((state: RootState) => state.persons.persons);
  const loading = useSelector((state: RootState) => state.persons.loading);
  const updating = useSelector((state: RootState) => state.persons.updating);
  const error = useSelector((state: RootState) => state.persons.error);

  const person = persons.find((p) => p.id === id);

  // État pour l'édition et le formulaire
  const [editing, setEditing] = useState<boolean>(false);
  // Personne supprimée : elle a quitté le store, on attend la redirection vers la liste
  const [deleted, setDeleted] = useState<boolean>(false);
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: undefined as string | undefined,
    phoneNumber: undefined as string | undefined,
  });

  // Redirection si l'utilisateur n'est pas authentifié
  useEffect(() => {
    if (!isAuthenticated) {
      router.push("/login");
    }
  }, [isAuthenticated, router]);

  // Chargement des personnes si elles ne sont pas en mémoire
  useEffect(() => {
    if (!persons.length) {
      dispatch(fetchPersons());
    }
  }, [dispatch, persons.length]);

  // Formulaire rempli quand la personne est trouvée ou mise à jour (pendant le rendu, sans effet)
  const [formPerson, setFormPerson] = useState<typeof person>(undefined);
  if (person && person !== formPerson) {
    setFormPerson(person);
    setFormData({
      firstName: person.firstName,
      lastName: person.lastName,
      email: person.email || undefined,
      phoneNumber: person.phoneNumber || "",
    });
  }

  // Affichage temporaire pour éviter un écran blanc avant la redirection
  if (!isAuthenticated) {
    return <p>Redirection en cours...</p>;
  }

  // Gestion du chargement et des erreurs
  if (loading) return <LoadingState />;
  if (error)
    return <p className="p-6 text-center text-lg text-destructive">{error}</p>;
  if (!person)
    return deleted ? (
      <p>Redirection en cours...</p>
    ) : (
      <p className="p-6 text-center text-lg text-destructive">
        Personne introuvable
      </p>
    );

  // Gestion des changements de formulaire
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  // Enregistrement des modifications : en cas de refus, le motif s'affiche et la fiche reste en édition
  const handleSave = async () => {
    if (!formData.firstName.trim() || !formData.lastName.trim()) {
      toast.error("Le prénom et le nom sont requis");
      return;
    }
    const updatedPerson: Person = {
      ...person,
      ...formData,
    };
    try {
      await dispatch(updatePerson(updatedPerson)).unwrap();
      setEditing(false);
    } catch (message) {
      toast.error(
        typeof message === "string" ? message : "Échec de la mise à jour"
      );
    }
  };

  const handleDeleted = () => {
    setDeleted(true);
    toast.success("La personne a bien été supprimée.");
    leavePage("/personnes");
  };

  return (
    <PageContainer>
      <PageHeader
        back={{ href: "/personnes", label: "Retour aux personnes" }}
        title={
          editing
            ? "Modifier les informations"
            : `${person.firstName} ${person.lastName}`
        }
        actions={
          <PersonActions
            person={person}
            editing={editing}
            onEdit={() => setEditing(true)}
            onSave={handleSave}
            onCancel={() => setEditing(false)}
            onDeleted={handleDeleted}
          />
        }
      />

      {editing ? (
        <PersonEditForm
          formData={formData}
          onChange={handleInputChange}
          onPhoneChange={(value) =>
            setFormData({ ...formData, phoneNumber: value })
          }
        />
      ) : (
        <PersonDetails person={person} />
      )}

      {!editing && person.id && <PersonAccessCard personId={person.id} />}
      {!editing && person.id && <AuditLogCard personId={person.id} />}

      {updating && (
        <p role="status" className="text-center text-muted-foreground">
          Mise à jour en cours...
        </p>
      )}
    </PageContainer>
  );
};

export default PersonDetail;
