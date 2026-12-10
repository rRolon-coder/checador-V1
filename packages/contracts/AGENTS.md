# Instrucciones para contratos compartidos

`@checador/contracts` es la fuente principal de verdad para los esquemas públicos y
es mantenido principalmente por backend con coordinación temprana de frontend.

- Definir contratos con Zod y derivar tipos TypeScript mediante `z.infer`; no duplicar
  interfaces paralelas ni exportar modelos Drizzle.
- Cada endpoint nuevo o modificado debe especificar request, response, parámetros,
  filtros, paginación, errores, permisos y ejemplos antes de implementar servidor o
  UI. OpenAPI debe referenciar los mismos esquemas siempre que sea técnicamente
  posible.
- Preferir cambios aditivos: nuevos campos opcionales, nuevos endpoints o nuevas
  variantes explícitas. No cambiar significado, eliminar, renombrar ni volver
  obligatorio un campo publicado sin coordinación y plan de migración.
- Los formatos compartidos —errores, UUID, timestamps, roles y paginación— deben ser
  consistentes. Los schemas deben rechazar datos ambiguos y no contener secretos ni
  detalles internos.
- Incluir pruebas de aceptación/rechazo y fixtures válidos para que frontend pueda
  simular la API. Un cambio de contrato requiere actualizar exportaciones, OpenAPI,
  documentación y consumidores afectados en cambios coordinados.
- No introducir generación automática de clientes durante esta transición. Orval u
  otra herramienta sólo se evaluará posteriormente y mediante decisión conjunta.
