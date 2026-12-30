/**
 * Filtro de ventas por sucursal (para `.or()`).
 *
 * Los cobros de comandas se guardaron un tiempo sin sucursal. Si el negocio tiene una sola,
 * esas ventas son suyas y se incluyen; con varias no se puede saber de cuál son.
 */
export function filtroVentasSucursal(sucursalId: string, totalSucursales: number): string {
  const propia = `sucursal_id.eq.${sucursalId}`;
  return totalSucursales === 1 ? `${propia},sucursal_id.is.null` : propia;
}
