import {PassThrough} from "node:stream";
import {setImmediate as yieldLoop} from "node:timers/promises";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

import type { ReportFilters, ReportRow, ReportType } from "@checador/contracts";

const titles: Record<ReportType, string> = {
  MEALS: "Comidas",
  OVERTIME: "Horas extra",
  WEEKLY_SUMMARY: "Resumen semanal",
  OVERTIME_ESTIMATES: "Estimaciones MXN",
  ATTENDANCE: "Asistencia general",
  PUNCTUALITY: "Puntualidad",
  TEMPORARY_EXITS: "Salidas temporales",
  INCIDENTS: "Incidencias y justificaciones",
  INTERVENTIONS: "Intervenciones administrativas",
};

const columns = [
  ["Fecha", "workDate"],
  ["Número", "employeeNumber"],
  ["Trabajador", "employeeName"],
  ["Estado laboral", "laborStatus"],
  ["Horario", "scheduleName"],
  ["Estado jornada", "dayStatus"],
  ["Categoría", "category"],
  ["Movimiento", "movementType"],
  ["Clasificación", "classification"],
  ["Inicio", "effectiveAt"],
  ["Fin", "endAt"],
  ["Duración (min)", "durationMinutes"],
  ["Salidas temporales (min)", "temporaryDurationMinutes"],
  ["Duración sin salidas (min)", "durationWithoutTemporaryMinutes"],
  ["Origen", "origin"],
  ["Intervención", "interventionAction"],
  ["Motivo", "reason"],
  ["Responsable", "actorName"],
] as const;

function filterText(filters: ReportFilters) {
  const values = [
    `Periodo: ${filters.from} a ${filters.to}`,
    `Vista: ${filters.view}`,
  ];
  for (const key of [
    "employeeId",
    "scheduleId",
    "laborStatus",
    "zoneId",
    "dayStatus",
    "classification",
    "interventionAction",
    "mealStatus",
    "overtimeStatus",
    "hasOvertime",
    "incidentType",
    "hasIncidents",
    "justified",
  ] as const) {
    const value = filters[key];
    if (value !== undefined) values.push(`${key}: ${value}`);
  }
  return values.join(" | ");
}
function cell(row: ReportRow, key: (typeof columns)[number][1]) {
  const value = row[key];
  return value === null ? "" : String(value);
}

function details(row: ReportRow) {
  const result: Record<string, string | number> = {
    coverage: row.justificationStatus ?? "",
    incidents:
      row.incidents?.map((x) => x.type + " " + x.status).join(", ") ?? "",
  };
  for (const [name, obj] of Object.entries({
    meal: row.meal,
    overtime: row.overtime,
    metrics: row.metrics,
  }))
    for (const [key, value] of Object.entries(obj ?? {}))
      result[name + "." + key] =
        typeof value === "number" ? value : String(value ?? "");
  for (const k of [
    "timezone",
    "mealStatus",
    "incidentTypes",
    "authorized",
    "justified",
    "weekStart",
    "partialWeek",
    "extraPermission",
    "hourlyRate",
    "amount",
    "employeeSubtotal",
    "grandTotal",
  ] as const)
    if (row[k] !== undefined) result[k] = String(row[k] ?? "");
  return result;
}
export async function createExcelReport(
  type: ReportType,
  filters: ReportFilters,
  rows: ReportRow[],
  generatedAt: string,
) {
  const stream = new PassThrough();
  const chunks:Buffer[]=[];
  stream.on('data',(chunk:Buffer)=>chunks.push(chunk));
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({stream,useStyles:true,useSharedStrings:true});
  workbook.creator = "Checador";
  workbook.created = new Date(generatedAt);
  const sheet = workbook.addWorksheet("Reporte", {
    views: [{ state: "frozen", ySplit: 5 }],
  });
  sheet.mergeCells(1, 1, 1, columns.length);
  sheet.getCell(1, 1).value = titles[type];
  sheet.getCell(1, 1).font = { bold: true, size: 16 };
  sheet.mergeCells(2, 1, 2, columns.length);
  sheet.getCell(2, 1).value = filterText(filters);
  sheet.mergeCells(3, 1, 3, columns.length);
  sheet.getCell(3, 1).value = `Generado: ${generatedAt}`;
  const fields = new Set<string>();
  for (const row of rows) for (const key of Object.keys(details(row))) fields.add(key);
  const extra = [...fields];
  sheet.columns = columns.map(([title]) => ({
    key: title,
    width: Math.min(40, Math.max(14, title.length + 4)),
  }));
  sheet.autoFilter = {
    from: { row: 5, column: 1 },
    to: { row: 5, column: columns.length + extra.length },
  };
  sheet.addRow([]);
  sheet.addRow([...columns.map(([title]) => title), ...extra]);
  sheet.getRow(5).font = { bold: true };
  for (const [index,row] of rows.entries()) {
    if(index && index%16===0) await yieldLoop();
    const values = details(row);
    const line = sheet.addRow([
      ...columns.map(([, key]) => cell(row, key)),
      ...extra.map((k) => values[k] ?? ""),
    ]);
    extra.forEach((k, i) => {
      const v = values[k];
      if (k.endsWith("Minutes") && typeof v === "number") {
        const c = line.getCell(columns.length + i + 1);
        c.value = v / 1440;
        c.numFmt = "[h]:mm";
      }
    });
    line.commit();
  }
  await workbook.commit();
  return Buffer.concat(chunks);
}

export function createPdfReport(
  type: ReportType,
  filters: ReportFilters,
  rows: ReportRow[],
  generatedAt: string,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 36,
      compress: false,
      info: { Title: titles[type], Author: "Checador" },
    });
    const chunks: Buffer[] = [];
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
    document.on("pageAdded", () => {
      document
        .fontSize(10)
        .text(
          titles[type] +
            " | " +
            filters.from +
            " - " +
            filters.to +
            " | " +
            filters.view,
        )
        .fontSize(7);
    });
    document.fontSize(16).text(titles[type]);
    document.moveDown(0.4).fontSize(8).text(filterText(filters));
    document.text(`Generado: ${generatedAt}`);
    document.moveDown();
    if (rows.length === 0)
      document.fontSize(10).text("Sin datos para los filtros seleccionados.");
    async function renderPages(){
    for (const [index,row] of rows.entries()) {
      if(index && index%4===0) await yieldLoop();
      if (document.y > 520) document.addPage();
      const parts = [
        row.workDate,
        row.employeeNumber,
        row.employeeName,
        row.category,
        row.movementType,
        row.classification,
        row.durationMinutes === null
          ? null
          : `total ${row.durationMinutes} min`,
        row.durationWithoutTemporaryMinutes === null
          ? null
          : `sin salidas ${row.durationWithoutTemporaryMinutes} min`,
        row.interventionAction,
        row.reason,
      ]
        .filter((value): value is string => value !== null)
        .map(String);
      document.fontSize(7).text(
        [
          ...parts,
          ...Object.entries(details(row))
            .filter(([, v]) => v !== "")
            .map(([k, v]) => k + "=" + v),
        ].join(" | "),
        { width: 770 },
      );
    }
    document.end();
    }
    void renderPages().catch(reject);
  });
}

export function reportTitle(type: ReportType) {
  return titles[type];
}
