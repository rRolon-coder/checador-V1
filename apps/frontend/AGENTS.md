# Instrucciones del equipo frontend

Aplican a `apps/frontend` y complementan las instrucciones de la raíz. Este equipo es
responsable de diseño, componentes visuales, navegación, formularios, consumo API,
estado cliente, experiencia de usuario y pruebas frontend.

- No modificar `apps/backend`, migraciones, infraestructura ni contratos públicos
  sin coordinación con backend. Proponer primero el cambio de contrato requerido.
- Consumir esquemas y tipos desde `@checador/contracts`; no duplicar manualmente
  modelos públicos ni importar código interno del backend.
- Usar `/api` como base relativa. En desarrollo Vite lo proxifica al backend; enviar
  cookies con `credentials: 'same-origin'` y el header `x-csrf-token` en mutaciones.
- Validar respuestas externas con los esquemas compartidos cuando sea relevante.
  Tratar todos los errores mediante el envelope público y no mostrar detalles
  internos.
- Las restricciones visuales mejoran UX, pero nunca sustituyen autorización o reglas
  del servidor. No reproducir reglas de negocio complejas como fuente de verdad.
- TanStack Query gestiona estado remoto y React Router la navegación protegida.
  Mantener componentes accesibles, responsivos, estados de carga/error/vacío y
  mensajes en español.
- Para trabajo anticipado usar fixtures que satisfagan contratos Zod acordados. No
  inventar campos o endpoints; marcar claramente datos simulados.
- Ejecutar typecheck, lint, pruebas frontend y build afectados. No eliminar ni
  reescribir interfaces existentes fuera del alcance solicitado.

Consultar `docs/FRONTEND_ONBOARDING.md` para instalación, estado funcional y flujo de
colaboración.
