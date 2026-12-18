> **Fase 10 vigente.** El registro ordinario pasa a la [API web personal](CHECADO_WEB.md).
> Sustituye las referencias anteriores al canal de WhatsApp, sus credenciales,
> tareas y vinculación telefónica obligatoria. Los registros firmados se conservan.

# Instalación de producción · fase 9A

Preparación para un único servidor Linux con Docker Engine, Compose v2, Node 24 para operaciones, OpenSSL y almacenamiento persistente. Ejecutar desde la raíz en Bash con acceso restringido a Docker. No reutilizar volúmenes, dominios, claves ni proyectos de desarrollo. El acceso al daemon permite leer las variables de contenedor. Reservarlo a operadores de confianza. No publicar salidas de inspect, config ni archivos de entorno.

## Instalación nueva

1. Resolver el dominio hacia el servidor y permitir sólo 80/443 para Caddy además del canal administrativo restringido. No poner otro proxy delante. PostgreSQL 18 sólo comparte la red interna de datos. Backend y Caddy comparten otra red privada y tienen salidas independientes. El backend necesita HTTPS saliente para Meta.
2. Crear /etc/checador protegido, con un subdirectorio keys vacío escribible por UID 1000 para la generación. Copiar infrastructure/production/.env.example a /etc/checador/production.env con permisos 0600. Usar rutas absolutas y definir KEY_FILE=/etc/checador/keys/signing.pem y DOMAIN con el nombre DNS sin esquema ni ruta. Generar por separado PG_ADMIN_PASSWORD, PG_HTTP_PASSWORD, SESSION_SECRET con 32 bytes aleatorios cada uno. Por ejemplo, en un terminal privado sin trazas, para crear el archivo una sola vez:

```bash
umask 077
set -C
awk -F= '/^(PG_ADMIN_PASSWORD|PG_HTTP_PASSWORD|SESSION_SECRET)=/ {
  "openssl rand -hex 32" | getline secret
  close("openssl rand -hex 32")
  print $1 "=" secret
  next
} { print }' infrastructure/production/.env.example > /etc/checador/production.env
```

Completar el archivo con un editor privado. Revisar que el shell no exporte variables homónimas que prevalezcan sobre el archivo.

3. Construir ambas imágenes. Sólo para una **instalación nueva**, generar el par y registrar la pública tras migrar. La CLI de generación falla si ya existe el archivo. El propietario del PEM debe ser UID 1000 con modo 0600. Retirar escritura sobre el directorio tras la generación.

```bash
dc() { docker compose --env-file /etc/checador/production.env -f compose.production.yaml "$@"; }
dc config -q
dc build --pull backend tools
docker run --rm --network none -v /etc/checador/keys:/keys checador-production-tools \
  node dist/cli/generate-signing-key.js --private-key-path /keys/signing.pem --public-key-path /keys/public.pem
dc up -d --wait postgres
dc run --rm tools
dc run --rm tools node dist/cli/initialize-integrity.js --timezone America/Mexico_City
dc run --rm backend node dist/cli/bootstrap-admin.js --username USUARIO --display-name "Nombre del responsable"
dc up -d --wait backend
```

Sustituir la zona IANA por la de la instalación antes de inicializar. Usar la consola interactiva para la contraseña. El volumen nuevo ejecuta init.sql una vez. El login checador_http usa SET ROLE checador_runtime sin herencia ni permisos de migración. Las migraciones existentes crean roles y transfieren propiedad, por lo que tools utiliza el administrador del clúster dedicado, exclusivamente bajo demanda y en la red privada. NODE_ENV=test en tools permite usar las CLI existentes sin credenciales Meta. Nunca ejecutar el servidor con tools. El servidor utiliza NODE_ENV=production, una clave montada en lectura y un salto de proxy. La comprobación de identidad precede al arranque de workers.

4. Revisar [operación y respaldo](OPERATIONS.md), avisos de dependencias, DNS y credenciales. **Sólo durante el despliegue público autorizado** ejecutar `dc up -d --wait caddy`. Caddy gestiona certificados y renovación en volúmenes persistentes. Sirve /api/* y bloquea diagnóstico y OpenAPI. El resto devuelve 404 hasta incorporar archivos estáticos bajo el mismo origen. Mantener sin CORS abierto. Las cookies son Secure, HttpOnly y SameSite=Lax. Conservar CSRF en mutaciones web. Hay un límite local de 300 solicitudes por IP y minuto, además de los bloqueos de login. Los webhooks usan su propia validación sobre cuerpo binario de hasta 1 MB. El resto de JSON admite 100 KB.



## Actualizaciones

Guardar versión, identificadores de imágenes y copia cifrada comprobada antes del cambio. Ensayar migraciones en aislamiento. Etiquetar las imágenes anteriores para conservarlas. Construir la nueva versión, detener caddy y backend, ejecutar `dc run --rm tools`, luego `dc up -d --wait backend` y comprobar salud antes de habilitar Caddy. Nunca repetir inicialización. Si el esquema sigue siendo compatible, volver a la imagen y configuración anteriores sin reconstruir con `dc up -d --no-build --wait backend` tras restituir la etiqueta anterior. Si hay incompatibilidad, mantener fuera de servicio y reconciliar con el procedimiento de recuperación. No degradar PostgreSQL sobre el mismo volumen.

## Dependencias antes de publicar

La repetición de npm audit --omit=dev confirmó los [ocho avisos de fase 8](EVIDENCE.md). npm ls confirmó que llegan a producción por ExcelJS 4.4.0, última versión publicada al revisar. Dos altos por ExcelJS y unzipper 0.10.14, seis moderados por glob 7.2.3, archiver, archiver-utils, zip-stream, rimraf y uuid 8.3.2. El uso actual genera libros en memoria sin extracción de archivos aportados por usuarios, patrones de exclusión configurables ni UUID v3/v5/v6 con buffer externo. Permanecen en la imagen. No habilitar esas rutas. Los rangos de ExcelJS excluyen las versiones corregidas y el downgrade sugerido rompe compatibilidad. Antes de publicar, reevaluar fixes, sustitución o aceptación explícita del riesgo residual y probar exportaciones. No se forzaron cambios de dependencias.


## Fase 12 · Web Push

[Configuración, suscripciones y recordatorios](PUSH.md). Desactivado por defecto.

### Actualizaciones de instalaciones antiguas

Detener todos los escritores y conservar un respaldo cifrado de datos e identidad.
En 0009 o 0010, antes de aplicar 0011, ejecutar con el migrador
`psql -X -v ON_ERROR_STOP=1 -f infrastructure/production/preflight-0011.sql`
sobre la conexión verificada. Cualquier fila requiere detener la actualización.
Revisar también inbox DEAD y jobs WHATSAPP completados. Archivar las colas
cifradas y reconciliar movimientos con sus folios antes de decidir con el
responsable qué hacer con cada pendiente. No marcar mensajes como entregados
para forzar el paso ni borrar tareas automáticamente. La 0011 retira las tablas
operativas incluso si el diagnóstico está vacío. Ensayar primero en una copia.

El arranque requiere el valor REVOKE_JUSTIFICATION de 0017 antes de escuchar
HTTP o iniciar workers. Es un marcador mínimo, no verifica todo el esquema.
Actualizar ese control al introducir otra migración obligatoria. Ver
[pruebas de actualización y recuperación](RELIABILITY_15D.md).
