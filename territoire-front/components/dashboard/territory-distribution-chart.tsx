"use client";

import React, { useEffect } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/card";
import { PieChart, Pie, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { useSelector } from "react-redux";
import { RootState, useAppDispatch } from "@/store/store";
import { fetchTerritoryDistributionByCity } from "@/store/slices/territory-statistics-slice";
import { useIsMobile } from "@/hooks/use-mobile";

interface TerritoryDistribution {
  cityName: string;
  territoryCount: number;
  percentage: number;
}

// Infobulle du graphique, définie hors du composant pour ne pas être recréée à chaque rendu
const CustomTooltip = ({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: TerritoryDistribution }>;
}) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-popover p-2 text-popover-foreground border rounded shadow-sm">
        <p className="font-semibold">{data.cityName}</p>
        <p>Territoires: {data.territoryCount}</p>
        <p>Pourcentage: {data.percentage.toFixed(2)}%</p>
      </div>
    );
  }
  return null;
};

interface TerritoryDistributionChartProps {
  startDate?: string;
  endDate?: string;
  periodLabel?: string;
}

export const TerritoryDistributionChart: React.FC<
  TerritoryDistributionChartProps
> = ({ startDate, endDate, periodLabel }) => {
  const dispatch = useAppDispatch();
  const isMobile = useIsMobile();
  const { territoryDistributionByCity, statisticsLoading, error } = useSelector(
    (state: RootState) => state.territoryStatistics
  );

  useEffect(() => {
    dispatch(
      fetchTerritoryDistributionByCity(
        startDate || endDate ? { startDate, endDate } : undefined
      )
    );
  }, [dispatch, startDate, endDate]);

  // Generate colors for the pie chart
  const COLORS = [
    "#0088FE",
    "#00C49F",
    "#FFBB28",
    "#FF8042",
    "#8884D8",
    "#82CA9D",
    "#FF6B6B",
    "#6B66FF",
  ];

  const descriptionText = periodLabel
    ? `Répartition des territoires par ville pour la période ${periodLabel}`
    : "Répartition des territoires par ville depuis le 01/09";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Distribution par ville</CardTitle>
        <CardDescription>{descriptionText}</CardDescription>
      </CardHeader>
      <CardContent>
        {statisticsLoading ? (
          <p>Chargement des statistiques...</p>
        ) : error ? (
          <p>Erreur: {error}</p>
        ) : territoryDistributionByCity.length === 0 ? (
          <div className="flex items-center justify-center h-[400px] text-muted-foreground">
            Aucune donnée pour cette période
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={400}>
            <PieChart>
              <Pie
                data={territoryDistributionByCity.map((entry, index) => ({
                  ...entry,
                  fill: COLORS[index % COLORS.length],
                }))}
                cx="50%"
                cy="50%"
                labelLine={false}
                outerRadius={isMobile ? "60%" : 150}
                fill="#8884d8"
                dataKey="territoryCount"
                nameKey="cityName"
                // Téléphone : pas la place pour le nom de la ville autour du graphique, la légende le donne
                label={({ name, percent }) =>
                  isMobile
                    ? `${((percent ?? 0) * 100).toFixed(0)}%`
                    : `${name}: ${((percent ?? 0) * 100).toFixed(0)}%`
                }
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
};
