import styles from "./ui.module.css";

// Clases para las celdas de <Table>: mantienen el mismo estilo en todos los módulos.
export const cell = {
  right: styles.alignRight,
  muted: styles.cellMuted,
  mono: styles.cellMono,
  strong: styles.cellStrong,
  actions: styles.cellActions,
  stack: styles.cellStack,
};

export const layout = {
  filterBar: styles.filterBar,
  filterSelect: `${styles.control} ${styles.filterSelect}`,
  resultCount: styles.resultCount,
  formGrid: styles.formGrid,
  formFull: styles.formFull,
  formSection: styles.formSection,
  formSectionTitle: styles.formSectionTitle,
  formActions: styles.formActions,
  statLine: styles.statLine,
};
