import { redirect } from "next/navigation";
import { modoApp } from "@/lib/configuracion";

export default function Inicio() {
  redirect(modoApp() === "lector" ? "/lector" : "/panel");
}
