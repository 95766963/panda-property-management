"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Image from "next/image";
import type { RentalUnit } from "@/types/rentals";
import { useText } from "@/components/locale-context";

type UnitImage = { id: string; media_file_id: string; original_name: string; display_order: number; is_cover: boolean; url: string };
type Lease = { id: string; status: string; starts_on: string; ends_on: string; monthly_rent: string; deposit_amount: string; tenants: { id: string; firstName: string; lastName: string; email?: string; isPrimary: boolean }[]; documents: { id:string; name:string; url:string }[] };
type TenantDraft = { firstName: string; lastName: string; email: string; phone: string };

export function UnitDetailsModal({ rental, onClose, onChanged }: { rental: RentalUnit; onClose: () => void; onChanged: () => void }) {
  const { text: t } = useText();
  const [tab, setTab] = useState<"images" | "leases">("images");
  const [imageScope, setImageScope] = useState<"unit" | "property">("unit");
  const [images, setImages] = useState<UnitImage[]>([]); const [leases, setLeases] = useState<Lease[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [showLeaseForm, setShowLeaseForm] = useState(false);
  const [editingLease,setEditingLease]=useState<Lease|null>(null);const[terminatingLease,setTerminatingLease]=useState<Lease|null>(null);
  const [tenants, setTenants] = useState<TenantDraft[]>([{ firstName: "", lastName: "", email: "", phone: "" }]);

  const imageCollectionUrl = imageScope === "unit" ? `/api/units/${rental.unitId}/images` : `/api/properties/${rental.propertyId}/images`;
  const loadImages = useCallback(async () => { const response = await fetch(imageCollectionUrl); if (response.ok) setImages((await response.json()).images); }, [imageCollectionUrl]);
  const loadLeases = useCallback(async () => { const response = await fetch(`/api/units/${rental.unitId}/leases`); if (response.ok) setLeases((await response.json()).leases); }, [rental.unitId]);
  useEffect(() => {
    Promise.all([
      fetch(`/api/units/${rental.unitId}/images`).then((response) => response.ok ? response.json() : Promise.reject()),
      fetch(`/api/units/${rental.unitId}/leases`).then((response) => response.ok ? response.json() : Promise.reject()),
    ]).then(([imageBody, leaseBody]) => { setImages(imageBody.images); setLeases(leaseBody.leases); })
      .catch(() => setError(t("Could not load unit records.","无法加载 Unit 记录。")))
      .finally(() => setLoading(false));
  }, [rental.unitId, t]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); const form = new FormData(event.currentTarget); const input = event.currentTarget.elements.namedItem("file") as HTMLInputElement;
    const response = await fetch(imageCollectionUrl, { method: "POST", body: form });
    if (!response.ok) { const body = await response.json().catch(() => ({})); setError(body.error || t("Upload failed.","上传失败。")); return; }
    input.value = ""; await loadImages(); onChanged();
  }
  async function updateImage(id: string, body: object) { setError(""); const response = await fetch(imageScope === "unit" ? `/api/images/${id}` : `/api/property-images/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); if (!response.ok) { setError(t("Image update failed.","图片更新失败。")); return; } await loadImages(); onChanged(); }
  async function removeImage(id: string) { if (!window.confirm(t("Archive this image?","归档这张图片？"))) return; const response = await fetch(imageScope === "unit" ? `/api/images/${id}` : `/api/property-images/${id}`, { method: "DELETE" }); if (!response.ok) { setError(t("Image could not be archived.","无法归档图片。")); return; } await loadImages(); onChanged(); }
  async function switchImageScope(scope: "unit"|"property") { setImageScope(scope); const url=scope==="unit"?`/api/units/${rental.unitId}/images`:`/api/properties/${rental.propertyId}/images`; const response=await fetch(url); if(response.ok)setImages((await response.json()).images); }

  async function createLease(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); const data = new FormData(event.currentTarget);
    const payload = { status: String(data.get("status")), startsOn: String(data.get("startsOn")), endsOn: String(data.get("endsOn")), monthlyRent: Number(data.get("monthlyRent")), depositAmount: Number(data.get("depositAmount") || 0), notes: String(data.get("notes") || ""), tenants };
    const response = await fetch(`/api/units/${rental.unitId}/leases`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    if (!response.ok) { const body = await response.json().catch(() => ({})); setError(body.error || "Lease could not be created."); return; }
    setShowLeaseForm(false); setTenants([{ firstName:"",lastName:"",email:"",phone:"" }]); await loadLeases(); onChanged();
  }
  async function uploadLeaseDocument(event: FormEvent<HTMLFormElement>, leaseId: string) {
    event.preventDefault(); setError(""); const form = new FormData(event.currentTarget); const input = event.currentTarget.elements.namedItem("file") as HTMLInputElement;
    const response = await fetch(`/api/leases/${leaseId}/documents`, { method:"POST", body:form });
    if (!response.ok) { const body=await response.json().catch(()=>({})); setError(body.error || "PDF upload failed."); return; }
    input.value=""; await loadLeases();
  }
  async function editLease(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(!editingLease)return;const data=new FormData(event.currentTarget);
    const response = await fetch(`/api/leases/${editingLease.id}`, { method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({monthlyRent:Number(data.get("monthlyRent")),depositAmount:Number(data.get("depositAmount")),startsOn:String(data.get("startsOn")),endsOn:String(data.get("endsOn")),status:String(data.get("status")),notes:String(data.get("notes")||"")}) });
    if (!response.ok) { const body=await response.json().catch(()=>({})); setError(body.error || "Lease update failed."); return; }
    setEditingLease(null);await loadLeases(); onChanged();
  }
  async function terminateLease(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(!terminatingLease)return;const data=new FormData(event.currentTarget);
    const response = await fetch(`/api/leases/${terminatingLease.id}`, { method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({status:"TERMINATED",terminatedOn:String(data.get("terminatedOn")),terminationReason:String(data.get("terminationReason")||"")}) });
    if (!response.ok) { const body=await response.json().catch(()=>({})); setError(body.error || "Lease termination failed."); return; }
    setTerminatingLease(null);await loadLeases(); onChanged();
  }
  function updateTenant(index: number, key: keyof TenantDraft, value: string) { setTenants((current) => current.map((tenant, i) => i === index ? { ...tenant, [key]: value } : tenant)); }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><section className="details-modal" role="dialog" aria-modal="true">
    <header><div><p className="eyebrow">{t("UNIT RECORDS","UNIT 档案")}</p><h2>{rental.propertyName} · Unit {rental.unitNumber}</h2><span>{rental.streetAddress}, {rental.city}</span></div><button className="close-button" onClick={onClose}>×</button></header>
    <nav className="detail-tabs"><button className={tab === "images" ? "active" : ""} onClick={() => setTab("images")}>{t("Images","图片")} <span>{images.length}</span></button><button className={tab === "leases" ? "active" : ""} onClick={() => setTab("leases")}>{t("Lease history","租约历史")} <span>{leases.length}</span></button></nav>
    <div className="details-content">{loading ? <div className="empty-state">{t("Loading records…","正在加载记录…")}</div> : tab === "images" ? <>
      <div className="image-scope"><button className={imageScope==="unit"?"active":""} onClick={()=>switchImageScope("unit")}>{t("Unit images","Unit 图片")}</button><button className={imageScope==="property"?"active":""} onClick={()=>switchImageScope("property")}>{t("Property images","房产图片")}</button></div><form className="upload-bar" onSubmit={upload}><label><input name="file" type="file" accept="image/jpeg,image/png,image/webp" required /><span>{t("Choose an image","选择图片")}</span></label><small>{t("JPEG, PNG or WebP · max 10 MB · up to 30","JPEG、PNG 或 WebP · 最大 10 MB · 最多 30 张")}</small><button className="primary-button">{t("Upload","上传")}</button></form>
      {images.length === 0 ? <div className="empty-state"><strong>No images yet</strong><span>Upload the first image to use it as the cover.</span></div> : <div className="image-grid">{images.map((image, index) => <article key={image.id} className={image.is_cover ? "cover" : ""}><Image src={image.url} alt={image.original_name} width={300} height={145} unoptimized /><div><strong>{image.is_cover ? "Cover image" : image.original_name}</strong><span><button disabled={index === 0} onClick={() => updateImage(image.id, { displayOrder: Math.max(0,image.display_order-1) })}>←</button><button disabled={index === images.length-1} onClick={() => updateImage(image.id, { displayOrder: image.display_order+1 })}>→</button>{!image.is_cover && <button onClick={() => updateImage(image.id, { isCover:true })}>Set cover</button>}<button className="danger-link" onClick={() => removeImage(image.id)}>Archive</button></span></div></article>)}</div>}
    </> : <>
      <div className="section-toolbar"><div><strong>{t("Lease history","租约历史")}</strong><span>{t("Past, current and upcoming agreements","历史、当前及未来租约")}</span></div><button className="primary-button" onClick={() => setShowLeaseForm(true)}>＋ {t("Add lease","添加租约")}</button></div>
      {leases.length === 0 ? <div className="empty-state"><strong>No leases recorded</strong><span>Add the first lease and its tenants.</span></div> : <div className="lease-list">{leases.map((lease) => <article key={lease.id}><div className="lease-status"><span className={`status ${lease.status.toLowerCase()}`}>{lease.status}</span><strong>${Number(lease.monthly_rent).toLocaleString()} <small>CAD / month</small></strong></div><div className="lease-dates"><span>Starts<strong>{lease.starts_on.slice(0,10)}</strong></span><span>Ends<strong>{lease.ends_on.slice(0,10)}</strong></span><span>Deposit<strong>${Number(lease.deposit_amount).toLocaleString()}</strong></span></div><div className="tenant-line">{lease.tenants.map((tenant) => <span key={tenant.id}>{tenant.firstName} {tenant.lastName}{tenant.isPrimary ? " · Primary" : ""}</span>)}</div><div className="lease-actions"><button onClick={() => setEditingLease(lease)}>Edit lease</button>{!["TERMINATED","CANCELLED","EXPIRED"].includes(lease.status) && <button className="danger-link" onClick={() => setTerminatingLease(lease)}>Terminate</button>}<form onSubmit={(event) => uploadLeaseDocument(event,lease.id)}><label><input name="file" type="file" accept="application/pdf" required /><span>＋ Select PDF</span></label><button>Upload</button></form></div>{lease.documents?.length > 0 && <div className="document-list">{lease.documents.map((document) => <a href={document.url} target="_blank" rel="noreferrer" key={document.id}>PDF · {document.name}</a>)}</div>}</article>)}</div>}
    </>}</div>
    {error && <p className="details-error">{error}</p>}
    {showLeaseForm && <div className="nested-modal"><form className="lease-form" onSubmit={createLease}><h3>{t("Add a lease","添加租约")}</h3><div className="form-grid"><label>{t("Status","状态")}<select name="status" defaultValue="PENDING"><option value="DRAFT">{t("Draft","草稿")}</option><option value="PENDING">{t("Pending","待生效")}</option><option value="ACTIVE">{t("Active","生效中")}</option><option value="EXPIRED">{t("Expired","已到期")}</option></select></label><label>{t("Starts","开始日期")}<input name="startsOn" type="date" required /></label><label>{t("Ends","结束日期")}<input name="endsOn" type="date" required /></label><label>{t("Monthly rent","月租")}<input name="monthlyRent" type="number" min="0" step="0.01" required defaultValue={rental.askingMonthlyRent} /></label><label>{t("Deposit","押金")}<input name="depositAmount" type="number" min="0" step="0.01" defaultValue={rental.defaultDeposit} /></label><label className="full">{t("Notes","备注")}<textarea name="notes" rows={2} /></label></div><h4>{t("Tenants","租客")} <small>{t("The first tenant is the primary contact.","第一位租客为主要联系人。")}</small></h4>{tenants.map((tenant,index) => <div className="tenant-fields" key={index}><input required placeholder={t("First name","名字")} value={tenant.firstName} onChange={(e) => updateTenant(index,"firstName",e.target.value)} /><input required placeholder={t("Last name","姓氏")} value={tenant.lastName} onChange={(e) => updateTenant(index,"lastName",e.target.value)} /><input type="email" placeholder={t("Email","邮箱")} value={tenant.email} onChange={(e) => updateTenant(index,"email",e.target.value)} /><input placeholder={t("Phone","电话")} value={tenant.phone} onChange={(e) => updateTenant(index,"phone",e.target.value)} />{tenants.length > 1 && <button type="button" onClick={() => setTenants((current) => current.filter((_,i) => i !== index))}>×</button>}</div>)}<button type="button" className="add-tenant" onClick={() => setTenants((current) => [...current,{firstName:"",lastName:"",email:"",phone:""}])}>＋ {t("Add another tenant","添加另一位租客")}</button><div className="nested-actions"><button type="button" className="secondary-button" onClick={() => setShowLeaseForm(false)}>{t("Cancel","取消")}</button><button className="primary-button">{t("Create lease","创建租约")}</button></div></form></div>}
    {editingLease&&<div className="nested-modal"><form className="lease-form compact" onSubmit={editLease}><h3>{t("Edit lease","编辑租约")}</h3><div className="form-grid"><label>{t("Status","状态")}<select name="status" defaultValue={editingLease.status}><option value="DRAFT">{t("Draft","草稿")}</option><option value="PENDING">{t("Pending","待生效")}</option><option value="ACTIVE">{t("Active","生效中")}</option><option value="EXPIRED">{t("Expired","已到期")}</option><option value="CANCELLED">{t("Cancelled","已取消")}</option></select></label><label>{t("Starts","开始日期")}<input name="startsOn" type="date" required defaultValue={editingLease.starts_on.slice(0,10)}/></label><label>{t("Ends","结束日期")}<input name="endsOn" type="date" required defaultValue={editingLease.ends_on.slice(0,10)}/></label><label>{t("Monthly rent","月租")}<input name="monthlyRent" type="number" min="0" step=".01" required defaultValue={editingLease.monthly_rent}/></label><label>{t("Deposit","押金")}<input name="depositAmount" type="number" min="0" step=".01" required defaultValue={editingLease.deposit_amount}/></label><label className="full">{t("Notes","备注")}<textarea name="notes" rows={2}/></label></div><div className="nested-actions"><button type="button" className="secondary-button" onClick={()=>setEditingLease(null)}>{t("Cancel","取消")}</button><button className="primary-button">{t("Save changes","保存修改")}</button></div></form></div>}
    {terminatingLease&&<div className="nested-modal"><form className="lease-form compact" onSubmit={terminateLease}><h3>{t("Terminate lease","终止租约")}</h3><p className="muted">{t("This preserves the lease history and releases the unit according to its availability date.","租约历史会被保留，Unit 将根据可入住日期重新释放。")}</p><div className="form-grid"><label>{t("Termination date","终止日期")}<input name="terminatedOn" type="date" required defaultValue={new Date().toISOString().slice(0,10)}/></label><label className="wide">{t("Reason","原因")}<input name="terminationReason" required/></label></div><div className="nested-actions"><button type="button" className="secondary-button" onClick={()=>setTerminatingLease(null)}>{t("Cancel","取消")}</button><button className="primary-button">{t("Confirm termination","确认终止")}</button></div></form></div>}
  </section></div>;
}
