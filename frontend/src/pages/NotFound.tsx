import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { Card, EmptyState, PageHeader } from "../components/ui";
import styles from "./NotFound.module.css";

export default function NotFound() {
  return (
    <div className={styles.page}>
      <PageHeader title="Página no encontrada" />
      <Card>
        <EmptyState
          icon={<Compass size={22} />}
          title="Esta dirección no existe"
          description="Puede que el enlace esté mal escrito o que la sección haya cambiado de lugar. Usá el menú para seguir."
          action={<Link className={styles.link} to="/dashboard">Ir al Centro de Control</Link>}
        />
      </Card>
    </div>
  );
}
