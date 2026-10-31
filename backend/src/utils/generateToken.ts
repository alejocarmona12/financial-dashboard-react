import jwt from "jsonwebtoken";

// La sesión se renueva sola mientras se usa el sistema (ver protect): el token vence recién
// después de DIAS_SESION días sin usarlo. Para salir antes, se cierra la sesión a mano.
export const DIAS_SESION = 30;

const generateToken = (id: string) => {
  return jwt.sign(
    { id },
    process.env.JWT_SECRET as string,
    {
      expiresIn: `${DIAS_SESION}d`,
    }
  );
};

export default generateToken;