import mongoose, { Schema } from "mongoose";
import { usuarioActual } from "./contexto";

// Registro de quién cargó y quién modificó por última vez cada documento.
// Se aplica a todos los modelos (debe importarse antes de definirlos).
// No se agrega al usuario mismo ni a documentos sin usuario en la petición (ej. scripts).

const autor = () => {
  const u = usuarioActual();
  return u ? { id: new mongoose.Types.ObjectId(u.usuarioId), nombre: u.nombre } : null;
};

// Solo en los documentos principales, no en sus subdocumentos (ítems, aplicaciones, etc.).
mongoose.set("applyPluginsToChildSchemas", false);

mongoose.plugin((schema: Schema) => {
  if (schema.path("password")) return; // modelo de usuarios
  schema.add({
    creadoPor: { type: Schema.Types.ObjectId, ref: "User" },
    creadoPorNombre: { type: String },
    modificadoPor: { type: Schema.Types.ObjectId, ref: "User" },
    modificadoPorNombre: { type: String },
  });

  schema.pre("save", function () {
    const a = autor();
    if (!a) return;
    if (this.isNew) this.set({ creadoPor: a.id, creadoPorNombre: a.nombre });
    this.set({ modificadoPor: a.id, modificadoPorNombre: a.nombre });
  });

  schema.pre("insertMany", function (docs: unknown) {
    const a = autor();
    if (!a) return;
    const lista = (Array.isArray(docs) ? docs : [docs]) as Array<Record<string, unknown>>;
    for (const d of lista) if (d && typeof d === "object") Object.assign(d, { creadoPor: a.id, creadoPorNombre: a.nombre, modificadoPor: a.id, modificadoPorNombre: a.nombre });
  });

  for (const op of ["findOneAndUpdate", "updateOne", "updateMany"] as const) {
    schema.pre(op, { document: false, query: true }, function () {
      const a = autor();
      if (!a || typeof this.getUpdate !== "function") return;
      const update = (this.getUpdate() ?? {}) as Record<string, unknown>;
      const set = (update.$set as Record<string, unknown>) ?? {};
      update.$set = { ...set, modificadoPor: a.id, modificadoPorNombre: a.nombre };
      if ((this.getOptions() as { upsert?: boolean }).upsert) {
        const onInsert = (update.$setOnInsert as Record<string, unknown>) ?? {};
        update.$setOnInsert = { ...onInsert, creadoPor: a.id, creadoPorNombre: a.nombre };
      }
      this.setUpdate(update);
    });
  }
});
