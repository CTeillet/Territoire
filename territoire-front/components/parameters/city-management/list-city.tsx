import React, { useEffect } from "react";
import { City } from "@/models/city";
import { useAppDispatch } from "@/store/store";
import {
  fetchCities,
  removeCity,
  updateCityBusiness,
  updateCityColor,
} from "@/store/slices/city-slice";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Trash2 } from "lucide-react";
import { compareNames } from "@/lib/utils";
import { toast } from "sonner";

const ListCity = ({ cities }: { cities: City[] }) => {
  const dispatch = useAppDispatch();
  const sortedCities = [...cities].sort((a, b) => compareNames(a.name, b.name));

  useEffect(() => {
    dispatch(fetchCities());
  }, [dispatch]);

  // Le serveur refuse de supprimer une ville qui contient encore des territoires
  const handleRemoveCity = async (id: string) => {
    const result = await dispatch(removeCity(id));
    if (removeCity.rejected.match(result)) {
      toast.error(result.payload ?? "Erreur lors de la suppression");
    }
  };

  const handleColorChange = async (id: string, colorHex: string) => {
    const result = await dispatch(updateCityColor({ id, colorHex }));
    if (updateCityColor.rejected.match(result)) {
      toast.error(result.payload ?? "Erreur lors du changement de couleur");
    }
  };

  const handleBusinessChange = async (id: string, business: boolean) => {
    const result = await dispatch(updateCityBusiness({ id, business }));
    if (updateCityBusiness.rejected.match(result)) {
      toast.error(result.payload ?? "Erreur lors de la mise à jour");
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Liste des villes</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-2/5">Nom</TableHead>
              <TableHead className="w-1/5 text-center">Couleur</TableHead>
              <TableHead className="w-1/5 text-center whitespace-normal">
                Zone d&apos;activités
              </TableHead>
              <TableHead className="w-1/5 text-center">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedCities.map((city) => (
              <TableRow key={city.id}>
                <TableCell className="flex items-center gap-3">
                  <span
                    className="inline-block w-4 h-4 rounded-full border"
                    style={{ backgroundColor: city.colorHex || "#cccccc" }}
                    title={city.colorHex || "#cccccc"}
                  />
                  {city.name}
                </TableCell>
                <TableCell className="text-center">
                  <input
                    type="color"
                    value={city.colorHex || "#cccccc"}
                    onChange={(e) => handleColorChange(city.id, e.target.value)}
                    className="w-10 h-10 p-0 border rounded"
                    aria-label={`Choisir couleur pour ${city.name}`}
                  />
                </TableCell>
                <TableCell className="text-center">
                  <Checkbox
                    checked={city.business ?? false}
                    onCheckedChange={(checked) =>
                      handleBusinessChange(city.id, checked === true)
                    }
                    aria-label={`${city.name} : zone d'activités, hors de l'estimation des logements`}
                  />
                </TableCell>
                <TableCell className="text-center">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveCity(city.id)}
                    aria-label={`Supprimer ${city.name}`}
                  >
                    <Trash2 className="w-5 h-5 text-destructive hover:text-destructive/80" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};

export default ListCity;
