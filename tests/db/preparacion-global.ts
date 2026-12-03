// @ts-expect-error -- módulo JavaScript sin tipos
import { prepararBd } from '../../scripts/db/preparar-bd.mjs';

export const BD_PRUEBAS = 'gsb_pruebas';

export default async function preparacionGlobal() {
  await prepararBd(BD_PRUEBAS);
}
