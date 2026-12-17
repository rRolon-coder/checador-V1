import PDFDocument from 'pdfkit';

export const specification = [
 'Protocolo 1. Los archivos JSON usan UTF-8. Cada evento y checkpoint conserva canonicalPayload como cadena. Decodificar la cadena JSON una vez y tomar sus bytes UTF-8 exactos, sin BOM, espacios adicionales ni salto final. El objeto original se serializó con JCS RFC 8785, sin normalización Unicode. SHA-256 produce hash hexadecimal minúsculo. Ed25519 firma los 32 bytes del digest, nunca el texto hexadecimal. signature usa Base64 estándar.',
 'El manifiesto usa el mismo procedimiento sobre JCS del objeto manifest.json sin el campo signature. Dominio payloadType EVIDENCE_MANIFEST_V1. files asocia cada ruta al SHA-256 de los bytes descomprimidos. El manifiesto se excluye. El hash del ZIP final queda en el servidor.',
 'keyId es ed25519: seguido del SHA-256 hexadecimal de la clave pública SPKI DER. publicKey es SPKI PEM. lifecycle en orden de sequence registra ACTIVATE, RETIRE y REVOKE con instante y motivo. La rotación conserva las firmas previas. La revocación requiere evaluar el contexto histórico y no borra validez matemática.',
 'INTEGRITY_EVENT_V1 usa schemaVersion 1 como texto. Cadena única por installationId. sequence arranca en 1 e incrementa uno. previousHash es el hash del evento anterior o 64 ceros en génesis. Los hashes y firmas propios están fuera del contenido. scope.previousHash y lastHash delimitan el segmento, head identifica la punta al consultar. Secuencias decimales como texto, UUID en minúsculas, instantes UTC con milisegundos. Coordenadas y distancias decimales sin ceros fraccionarios finales.',
 'CHECKPOINT_V1 usa protocolVersion 1 como texto. checkpointSequence crece desde 1. previousCheckpointHash enlaza el anterior o 64 ceros. localDate identifica el día local, generatedAt la generación real, lastEventSequence y lastEventHash la cabecera observada. Son referencias internas sin certificación externa.',
 'HISTORICAL_VERSION_V1 usa schemaVersion, versionType, versionId, effectiveFrom y content. hash es SHA-256 de canonicalContent en UTF-8. references contiene type, id y hash, nulo cuando sólo hay identidad. eventId enlaza la creación. Los eventos externos al tramo en dependencies son contexto adicional y no amplían la secuencia declarada.',
 'Las claves incluidas requieren una referencia de confianza independiente. El paquete no certifica hora, presencia física, integridad del servidor ni cumplimiento legal.'
];
export const dictionary = [
 'Formato 2. reportes/meals.json y reportes/overtime.json contienen vistas ORIGINAL y EFFECTIVE (view), minutos y referencias de jornada. Se omiten tarifas e importes. Los saldos consideran la semana desde el lunes.',
 'manifest.json identifica extracción (id), auditorId, installationId, generatedAt, timezone IANA, formatVersion, protocolVersion, keyId, filters solicitados y scope efectivo. sequenceFrom y sequenceTo son inclusivos. eventCount cuenta sólo events. Un tramo vacío tiene límites nulos.',
 'events.json y checkpoints.json contienen sequence, canonicalPayload, hash, signature y keyId. En eventos eventId identifica la operación, eventType su clase, employeeId el trabajador si aplica, recordedAt el registro, effectiveAt la vigencia si aplica, actor.type SYSTEM o USER con userId y source el canal. data contiene valores propios de cada operación.',
 'configurations.json incluye historia global por kind e id. Estado, teléfono, asignaciones, horario semanal, zona y parámetros conservan vigencias. outsideSegment marca dependencias externas y eventSequence identifica el evento de origen. public_keys.json y checkpoints.json cubren toda la instalación.',
 'Los reportes usan fecha laboral local y la vista ORIGINAL o EFFECTIVE al corte de lectura. attendance.json contiene las mismas filas con identificadores, horario, zona original y categorías. Duraciones en minutos informativos, null si se desconocen. WORKDAY_NO_RECORD no determina una falta injustificada. OPEN es jornada abierta, COMPLETED finalizada e INCOMPLETE incompleta.',
 'OVERTIME_START inicia tiempo extraordinario y OVERTIME_AUTO_CLOSED lo limita sin fabricar salida. OVERTIME_RATE_COMMITMENT solo identifica la versión privada. Tarifa, nonce e importes quedan fuera de esta extracción y no se pueden comprobar con ella. MEAL_START abre comida, MEAL_END la termina. ON_MEAL distingue comida de permiso. mealStartTime y mealEndTime son horas locales. weeklyOrdinaryLimitMinutes y mealReturnToleranceMinutes son minutos. CHECK_IN inicia, TEMPORARY_EXIT abre un permiso, TEMPORARY_RETURN lo termina y CHECK_OUT finaliza incluso sin regreso. SESSION_AUTO_CLOSED no crea salida. movementId identifica el movimiento y attendanceDayId la jornada. ON_TIME indica puntualidad, LATE retardo, EARLY salida anticipada y AFTER_SCHEDULE salida posterior.',
 'operation.incidents fija pares type y movementId al justificar. ATTENDANCE_REVOKE_JUSTIFICATION referencia operation.justificationId y revoca el conjunto entero. Sin lista histórica no inferir cobertura individual.',
 'ATTENDANCE_JUSTIFY documenta, COMPLETE incorpora, CORRECT rectifica e INVALIDATE excluye. data contiene interventionId, workDate, reason y operation con alcance DAY o MOVEMENT y valores reconocidos. Se aplican por secuencia al trabajador y fecha. Se conserva el original. corrections enumera eventos por fecha laboral del reporte incluso registrados después del periodo. includedInSegment indica pertenencia a events. ORIGINAL ignora sus efectos.'
];
export function technicalPdf(title:string,paragraphs:string[]){
 return new Promise<Buffer>((resolve,reject)=>{
  const doc=new PDFDocument({size:'A4',margin:48});
  const chunks:Buffer[]=[];
  doc.on('data',(b:Buffer)=>chunks.push(b));
  doc.on('error',reject);
  doc.on('end',()=>resolve(Buffer.concat(chunks)));
  doc.fontSize(17).text(title).moveDown();
  for(const p of paragraphs)doc.fontSize(10).text(p,{lineGap:2}).moveDown();
  doc.end();
 });
}
