import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

import type { ReportFilters, ReportRow, ReportType } from '@checador/contracts';

const titles:Record<ReportType,string>={
  ATTENDANCE:'Asistencia general',PUNCTUALITY:'Puntualidad',TEMPORARY_EXITS:'Salidas temporales',
  INCIDENTS:'Incidencias y justificaciones',INTERVENTIONS:'Intervenciones administrativas',
};

const columns=[
  ['Fecha','workDate'],['Número','employeeNumber'],['Trabajador','employeeName'],['Estado laboral','laborStatus'],
  ['Horario','scheduleName'],['Estado jornada','dayStatus'],['Categoría','category'],['Movimiento','movementType'],
  ['Clasificación','classification'],['Inicio','effectiveAt'],['Fin','endAt'],['Duración (min)','durationMinutes'],
  ['Salidas temporales (min)','temporaryDurationMinutes'],['Duración sin salidas (min)','durationWithoutTemporaryMinutes'],
  ['Origen','origin'],['Intervención','interventionAction'],['Motivo','reason'],['Responsable','actorName'],
] as const;

function filterText(filters:ReportFilters){const values=[`Periodo: ${filters.from} a ${filters.to}`,`Vista: ${filters.view}`];for(const key of ['employeeId','scheduleId','laborStatus','zoneId','dayStatus','classification','interventionAction'] as const){const value=filters[key];if(value!==undefined)values.push(`${key}: ${value}`);}return values.join(' | ');}
function cell(row:ReportRow,key:typeof columns[number][1]){const value=row[key];return value===null?'':String(value);}

export async function createExcelReport(type:ReportType,filters:ReportFilters,rows:ReportRow[],generatedAt:string){
  const workbook=new ExcelJS.Workbook();workbook.creator='Checador';workbook.created=new Date(generatedAt);
  const sheet=workbook.addWorksheet('Reporte',{views:[{state:'frozen',ySplit:5}]});
  sheet.mergeCells(1,1,1,columns.length);sheet.getCell(1,1).value=titles[type];sheet.getCell(1,1).font={bold:true,size:16};
  sheet.mergeCells(2,1,2,columns.length);sheet.getCell(2,1).value=filterText(filters);
  sheet.mergeCells(3,1,3,columns.length);sheet.getCell(3,1).value=`Generado: ${generatedAt}`;
  sheet.addRow([]);sheet.addRow(columns.map(([title])=>title));sheet.getRow(5).font={bold:true};
  for(const row of rows)sheet.addRow(columns.map(([,key])=>cell(row,key)));
  sheet.columns=columns.map(([title])=>({key:title,width:Math.min(40,Math.max(14,title.length+4))}));
  sheet.autoFilter={from:{row:5,column:1},to:{row:5,column:columns.length}};
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export function createPdfReport(type:ReportType,filters:ReportFilters,rows:ReportRow[],generatedAt:string):Promise<Buffer>{
  return new Promise((resolve,reject)=>{const document=new PDFDocument({size:'A4',layout:'landscape',margin:36,compress:false,info:{Title:titles[type],Author:'Checador'}});const chunks:Buffer[]=[];document.on('data',(chunk:Buffer)=>chunks.push(chunk));document.on('end',()=>resolve(Buffer.concat(chunks)));document.on('error',reject);
    document.fontSize(16).text(titles[type]);document.moveDown(0.4).fontSize(8).text(filterText(filters));document.text(`Generado: ${generatedAt}`);document.moveDown();
    if(rows.length===0)document.fontSize(10).text('Sin datos para los filtros seleccionados.');
    for(const row of rows){if(document.y>520)document.addPage();const parts=[row.workDate,row.employeeNumber,row.employeeName,row.category,row.movementType,row.classification,row.durationMinutes===null?null:`total ${row.durationMinutes} min`,row.durationWithoutTemporaryMinutes===null?null:`sin salidas ${row.durationWithoutTemporaryMinutes} min`,row.interventionAction,row.reason].filter((value):value is string=>value!==null).map(String);document.fontSize(7).text(parts.join(' | '),{width:770});}
    document.end();});
}

export function reportTitle(type:ReportType){return titles[type];}
