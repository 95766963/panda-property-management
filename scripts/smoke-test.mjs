import "dotenv/config";
import { readFile } from "node:fs/promises";
const base="http://localhost:3000";
const login=await fetch(`${base}/api/auth/login`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD})});
if(!login.ok)throw new Error(`Login failed: ${login.status}`);
const cookie=login.headers.get("set-cookie")?.split(";")[0];if(!cookie)throw new Error("Session cookie missing");
const results=[];
for(const path of ["/api/dashboard","/api/rentals?pageSize=100","/api/maintenance","/api/agents","/api/tenants","/api/archive","/api/audit-logs","/api/settings"]){const response=await fetch(base+path,{headers:{cookie}});results.push([path,response.status]);if(!response.ok)throw new Error(`${path} failed: ${response.status}`);}
const form=new FormData();form.set("file",new Blob([await readFile("public/templates/property-import-template.xlsx")],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),"property-import-template.xlsx");
const preview=await fetch(`${base}/api/imports/preview`,{method:"POST",headers:{cookie},body:form});results.push(["/api/imports/preview",preview.status]);if(!preview.ok)throw new Error(`Import preview failed: ${preview.status} ${await preview.text()}`);
const data=await preview.json();if(data.rows.length!==1||data.rows[0].errors.length)throw new Error("Import preview did not validate the template example");
console.log(results.map(([path,status])=>`${status} ${path}`).join("\n"));
