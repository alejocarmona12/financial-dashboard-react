/**
 * Después de una validación fallida, lleva el foco al primer campo con error
 * (marcado con aria-invalid). Así el usuario, y los lectores de pantalla,
 * llegan directo a lo que hay que corregir.
 */
export const focusFirstError = (formId: string) => {
  requestAnimationFrame(() => {
    const field = document.getElementById(formId)?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.focus();
  });
};
