import mongoose from "mongoose";

// Roles de la empresa:
// - dueño: todo, incluida la gestión de usuarios (es "la empresa": sus datos son los de todos).
// - contador: facturas, compras, gastos, cobros e impuestos; consulta OC y trabajos.
// - mantenimiento: mantenimiento y combustible de las máquinas, sin totales de gasto.
export const ROLES = ["dueño", "contador", "mantenimiento"] as const;
export type Rol = (typeof ROLES)[number];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
    },

    password: {
      type: String,
      required: true,
    },

    rol: { type: String, enum: ROLES, default: "dueño" },
    // Cuenta del dueño a la que pertenece este usuario. Vacío = es el dueño.
    empresaId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    activo: { type: Boolean, default: true },
    // Contraseña temporal puesta por el dueño: se pide cambiarla al entrar.
    debeCambiarPassword: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model("User", userSchema);
