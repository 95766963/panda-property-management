"use client";
import { FormEvent, useState } from "react";
import { useText } from "@/components/locale-context";
type PreviewRow={rowNumber:number;data:Record<string,unknown>;errors:string[];conflict:{property_id:string;unit_id:string}|null;recommendedAction:string;action?:string};

export function ImportView(){
  const{text:t}=useText();
  const[rows,setRows]=useState<PreviewRow[]>([]),[fileName,setFileName]=useState("");
  const[summary,setSummary]=useState<Record<string,number>|null>(null),[error,setError]=useState(""),[result,setResult]=useState("");
  async function preview(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError("");setResult("");
    const form=new FormData(event.currentTarget),file=form.get("file") as File;
    const response=await fetch("/api/imports/preview",{method:"POST",body:form});
    const body=await response.json();
    if(!response.ok){setError(body.error||t("Preview failed.","预览失败。"));return;}
    setFileName(file.name);setRows(body.rows.map((r:PreviewRow)=>({...r,action:r.recommendedAction==="REVIEW"?"SKIP":r.recommendedAction})));setSummary(body.summary);
  }
  function action(index:number,value:string){setRows(current=>current.map((row,i)=>i===index?{...row,action:value}:row));}
  async function commit(){
    setError("");
    const response=await fetch("/api/imports/commit",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({fileName,fileType:fileName.toLowerCase().endsWith(".csv")?"CSV":"XLSX",rows:rows.map(r=>({action:r.action,conflict:r.conflict,data:r.data}))})});
    const body=await response.json();if(!response.ok){setError(body.error||t("Import failed.","导入失败。"));return;}
    setResult(t(`Imported ${body.imported}, skipped ${body.skipped}, errors ${body.errors}.`,`已导入 ${body.imported} 条，跳过 ${body.skipped} 条，错误 ${body.errors} 条。`));
  }
  return <><header className="topbar"><div><p className="eyebrow">{t("DATA TOOLS","数据工具")}</p><h1>{t("Import properties","导入房源")}</h1></div><a className="secondary-button" href="/templates/property-import-template.xlsx" download>{t("Download XLSX template","下载 XLSX 模板")}</a></header>
    <section className="import-panel"><form onSubmit={preview}><input name="file" type="file" accept=".csv,.xlsx" required/><button className="primary-button">{t("Preview and validate","预览并验证")}</button></form><p>{t("CSV and XLSX · maximum 1,000 rows · nothing is written until confirmation.","支持 CSV 和 XLSX · 最多 1,000 行 · 确认前不会写入数据。")}</p></section>
    {error&&<div className="error-banner">{error}</div>}
    {summary&&<><section className="import-summary"><span>{t("Total","总计")} <strong>{summary.total}</strong></span><span>{t("Valid","有效")} <strong>{summary.valid}</strong></span><span>{t("Conflicts","冲突")} <strong>{summary.conflicts}</strong></span><span>{t("Errors","错误")} <strong>{summary.errors}</strong></span></section>
      <section className="data-panel import-table"><div className="data-row table-header"><span>{t("Row","行")}</span><span>{t("Property / address","房产/地址")}</span><span>Unit</span><span>{t("Validation","验证")}</span><span>{t("Action","操作")}</span></div>
        {rows.map((row,index)=><div className="data-row" key={row.rowNumber}><span>{row.rowNumber}</span><span><strong>{String(row.data.property_name)}</strong><small>{String(row.data.street_address)}</small></span><span>{String(row.data.unit_number)}</span><span className={row.errors.length?"row-error":"row-valid"}>{row.errors.length?row.errors.join("; "):row.conflict?t("Existing record","已有记录"):t("Ready","可导入")}</span><span><select value={row.action} disabled={row.errors.length>0} onChange={e=>action(index,e.target.value)}><option value="CREATE">{t("Create","创建")}</option>{row.conflict&&<option value="UPDATE">{t("Update","更新")}</option>}<option value="SKIP">{t("Skip","跳过")}</option></select></span></div>)}
      </section><div className="import-confirm"><span>{result}</span><button className="primary-button" onClick={commit}>{t("Confirm import","确认导入")}</button></div></>}
  </>;
}
