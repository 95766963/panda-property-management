import fs from "node:fs/promises";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const outputDir = new URL("../outputs/panda_import_template/", import.meta.url).pathname.replace(/^\/(.:)/, "$1");
const previewDir = new URL("./previews/", import.meta.url).pathname.replace(/^\/(.:)/, "$1");
await fs.mkdir(outputDir, { recursive: true });
await fs.mkdir(previewDir, { recursive: true });

const workbook = Workbook.create();
const data = workbook.worksheets.add("Import Template");
const guide = workbook.worksheets.add("Field Guide");
data.showGridLines = false;
guide.showGridLines = false;

const headers = ["property_name","property_type","street_address","city","province_code","postal_code","unit_number","bedrooms","bathrooms","area_sq_ft","parking_spaces","furnishing_status","pet_policy","monthly_rent","deposit","agent_first_name","agent_last_name","agent_email"];
const example = ["Harbour View Apartments","APARTMENT_BUILDING","1234 Example Street","Vancouver","BC","V6H 1A1","101",2,1,825,1,"UNFURNISHED","CONDITIONAL",2850,1425,"Maya","Chen","maya.chen@example.test"];
data.getRange("A1:R1").values = [headers];
data.getRange("A2:R2").values = [example];
data.getRange("A1:R1").format = { fill:"#1F6B50", font:{bold:true,color:"#FFFFFF"}, wrapText:true, verticalAlignment:"center" };
data.getRange("A1:R1").format.rowHeight = 36;
data.getRange("A2:R200").format = { fill:"#FFFFFF", font:{color:"#26332F"}, borders:{insideHorizontal:{style:"thin",color:"#E5E9E7"}} };
data.getRange("A2:R200").format.rowHeight = 22;
data.getRange("H2:O200").format.horizontalAlignment = "right";
data.getRange("N2:O200").format.numberFormat = '"$"#,##0.00';
data.getRange("P2:Q200").format.horizontalAlignment = "center";
data.getRange("A:R").format.columnWidth = 15;
data.getRange("A:A").format.columnWidth = 26; data.getRange("B:B").format.columnWidth = 28; data.getRange("C:C").format.columnWidth = 30; data.getRange("D:D").format.columnWidth = 18; data.getRange("N:O").format.columnWidth = 22; data.getRange("P:Q").format.columnWidth = 24; data.getRange("R:R").format.columnWidth = 30;
data.freezePanes.freezeRows(1);
data.getRange("B2:B200").dataValidation = { rule:{type:"list",values:["DETACHED_HOUSE","APARTMENT_BUILDING","CONDO","TOWNHOUSE","DUPLEX","MULTIPLEX","COMMERCIAL","OTHER"]} };
data.getRange("E2:E200").dataValidation = { rule:{type:"list",values:["BC","AB","SK","MB","ON","QC","NB","NS","PE","NL","YT","NT","NU"]} };
data.getRange("L2:L200").dataValidation = { rule:{type:"list",values:["UNFURNISHED","PARTIALLY_FURNISHED","FURNISHED"]} };
data.getRange("M2:M200").dataValidation = { rule:{type:"list",values:["ALLOWED","CONDITIONAL","NOT_ALLOWED"]} };

guide.getRange("A1:D1").merge(); guide.getRange("A1").values=[["Panda Property Import Template"]];
guide.getRange("A1:D1").format={fill:"#153B30",font:{bold:true,color:"#FFFFFF",size:18},verticalAlignment:"center"}; guide.getRange("A1:D1").format.rowHeight=42;
guide.getRange("A3:D3").values=[["Column","Required","Format","Notes"]];
const descriptions = [
  ["property_name","Yes","Text","Building or property display name"],["property_type","Yes","Dropdown","Use one of the provided property type codes"],["street_address","Yes","Text","Canadian street address; conflicts use address + unit"],["city","Yes","Text","City name"],["province_code","Yes","Dropdown","Two-letter Canadian province or territory code"],["postal_code","Yes","Text","Canadian postal code"],["unit_number","Yes","Text","Unique within the same property"],["bedrooms","No","Number","Supports half values where needed"],["bathrooms","No","Number","Supports values such as 1.5"],["area_sq_ft","No","Whole number","Area in square feet"],["parking_spaces","No","Whole number","Defaults to zero"],["furnishing_status","No","Dropdown","Defaults to UNFURNISHED"],["pet_policy","No","Dropdown","Defaults to NOT_ALLOWED"],["monthly_rent","Yes","CAD","Current asking monthly rent"],["deposit","No","CAD","Defaults to zero"],["agent_first_name","No","Text","Optional agent assignment"],["agent_last_name","No","Text","Optional agent assignment"],["agent_email","No","Email","Used to match an existing agent"]
];
guide.getRange(`A4:D${3+descriptions.length}`).values=descriptions;
guide.getRange("A3:D3").format={fill:"#DDEBE5",font:{bold:true,color:"#153B30"},borders:{bottom:{style:"medium",color:"#83A99A"}}};
guide.getRange(`A4:D${3+descriptions.length}`).format={borders:{insideHorizontal:{style:"thin",color:"#E5E9E7"}},wrapText:true};
guide.getRange("A:A").format.columnWidth=24;guide.getRange("B:B").format.columnWidth=12;guide.getRange("C:C").format.columnWidth=18;guide.getRange("D:D").format.columnWidth=48;
guide.freezePanes.freezeRows(3);

const check = await workbook.inspect({kind:"table",range:"Import Template!A1:R3",include:"values,formulas",tableMaxRows:3,tableMaxCols:18});
console.log(check.ndjson);
const errors = await workbook.inspect({kind:"match",searchTerm:"#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A",options:{useRegex:true,maxResults:100},summary:"formula error scan"});
console.log(errors.ndjson);
for (const sheetName of ["Import Template","Field Guide"]) {
  const range = sheetName === "Import Template" ? "A1:R8" : "A1:D21";
  const preview = await workbook.render({sheetName,range,autoCrop:"all",scale:1,format:"png"});
  await fs.writeFile(`${previewDir}/${sheetName.replaceAll(" ","-").toLowerCase()}.png`,new Uint8Array(await preview.arrayBuffer()));
}
const output = await SpreadsheetFile.exportXlsx(workbook);
await output.save(`${outputDir}/property-import-template.xlsx`);
