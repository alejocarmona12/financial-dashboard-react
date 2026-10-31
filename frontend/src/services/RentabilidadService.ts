import api from "./Api";
import type { Rentabilidad } from "../types/Rentabilidad";

export const obtenerRentabilidad = async (desde: string, hasta: string) =>
  (await api.get<Rentabilidad>("/rentabilidad", { params: { desde, hasta } })).data;
