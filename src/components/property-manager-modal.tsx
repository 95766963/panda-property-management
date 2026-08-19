"use client";

import { FormEvent, useState } from "react";
import type { AgentOption, RentalUnit } from "@/types/rentals";
import { useText } from "@/components/locale-context";

const propertyTypes = [
  ["DETACHED_HOUSE", "Detached house"], ["APARTMENT_BUILDING", "Apartment building"], ["CONDO", "Condo"],
  ["TOWNHOUSE", "Townhouse"], ["DUPLEX", "Duplex"], ["MULTIPLEX", "Multiplex"], ["COMMERCIAL", "Commercial"], ["OTHER", "Other"],
];
const provinces = ["BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "PE", "NL", "YT", "NT", "NU"];

type Props = {
  mode: "create" | "edit" | "add-unit";
  rental?: RentalUnit;
  agents: AgentOption[];
  onClose: () => void;
  onSaved: () => void;
  onAgentCreated: (agent: AgentOption) => void;
  onAddUnit: (rental: RentalUnit) => void;
};

function text(data: FormData, key: string) { return String(data.get(key) || "").trim(); }
function number(data: FormData, key: string) { return Number(data.get(key) || 0); }

export function PropertyManagerModal({ mode, rental, agents, onClose, onSaved, onAgentCreated, onAddUnit }: Props) {
  const { text: t } = useText();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showAgentForm, setShowAgentForm] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState(rental?.agentId || "");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError("");
    const data = new FormData(event.currentTarget);
    const unit = {
      unitNumber: text(data, "unitNumber"), bedrooms: number(data, "bedrooms"), bathrooms: number(data, "bathrooms"),
      areaSqFt: text(data, "areaSqFt") ? number(data, "areaSqFt") : null, parkingSpaces: number(data, "parkingSpaces"),
      furnishingStatus: text(data, "furnishingStatus"), petPolicy: text(data, "petPolicy"),
      askingMonthlyRent: number(data, "askingMonthlyRent"), defaultDeposit: number(data, "defaultDeposit"),
      availableFrom: text(data, "availableFrom") || null, statusOverride: text(data, "statusOverride") || null,
      statusOverrideReason: text(data, "statusOverrideReason") || null, agentId: selectedAgent || null,
    };
    const payload = mode === "create" ? {
      name: text(data, "name"), propertyType: text(data, "propertyType"), streetAddress: text(data, "streetAddress"),
      city: text(data, "city"), provinceCode: text(data, "provinceCode"), postalCode: text(data, "postalCode"),
      description: text(data, "propertyDescription") || null, agentId: selectedAgent || null, unit,
    } : unit;
    const url = mode === "create" ? "/api/properties" : mode === "add-unit" ? `/api/properties/${rental!.propertyId}/units` : `/api/units/${rental!.unitId}`;
    const response = await fetch(url, {
      method: mode === "edit" ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
    });
    setSaving(false);
    if (!response.ok) { const body = await response.json().catch(() => ({})); setError(body.error || t("The record could not be saved.","无法保存记录。")); return; }
    onSaved();
  }

  async function createAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/agents", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ firstName: text(data, "firstName"), lastName: text(data, "lastName"), email: text(data, "agentEmail"), phone: text(data, "agentPhone") }) });
    if (!response.ok) { const body = await response.json().catch(() => ({})); setError(body.error || t("The agent could not be created.","无法创建经纪人。")); return; }
    const { agent } = await response.json(); onAgentCreated(agent); setSelectedAgent(agent.id); setShowAgentForm(false);
  }

  async function archive() {
    if (!rental || !window.confirm(t(`Archive Unit ${rental.unitNumber}? Historical records will be preserved.`,`归档 Unit ${rental.unitNumber}？历史记录将被保留。`))) return;
    setSaving(true); setError("");
    const response = await fetch(`/api/units/${rental.unitId}`, { method: "DELETE" });
    setSaving(false);
    if (!response.ok) { setError(t("The unit could not be archived.","无法归档 Unit。")); return; }
    onSaved();
  }
  async function editProperty() {
    if (!rental) return;
    const name=window.prompt(t("Property name","房产名称"),rental.propertyName);if(name===null)return;
    const streetAddress=window.prompt(t("Street address","街道地址"),rental.streetAddress);if(streetAddress===null)return;
    const city=window.prompt(t("City","城市"),rental.city);if(city===null)return;
    const provinceCode=window.prompt(t("Province code","省份代码"),rental.provinceCode);if(provinceCode===null)return;
    const postalCode=window.prompt(t("Postal code","邮政编码"),rental.postalCode);if(postalCode===null)return;
    setSaving(true);setError("");const response=await fetch(`/api/properties/${rental.propertyId}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({name,streetAddress,city,provinceCode,postalCode})});setSaving(false);
    if(!response.ok){const body=await response.json().catch(()=>({}));setError(body.error||t("Property update failed.","房产更新失败。"));return;}onSaved();
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="manager-modal" role="dialog" aria-modal="true" aria-labelledby="manager-title">
      <header><div><p className="eyebrow">{t("PROPERTY MANAGEMENT","房产管理")}</p><h2 id="manager-title">{mode === "create" ? t("Add a rental property","添加租赁房产") : mode === "add-unit" ? t(`Add a unit at ${rental?.propertyName}`,`为 ${rental?.propertyName} 添加 Unit`) : t(`Edit Unit ${rental?.unitNumber}`,`编辑 Unit ${rental?.unitNumber}`)}</h2></div><button className="close-button" onClick={onClose} aria-label={t("Close","关闭")}>×</button></header>
      <form onSubmit={save}>
        <div className="modal-scroll">
          {mode === "create" && <fieldset><legend>{t("Property","房产")}</legend><div className="form-grid">
            <label className="wide">{t("Property name","房产名称")}<input name="name" required placeholder={t("e.g. Westview Apartments","例如：Westview Apartments")} /></label>
            <label>{t("Property type","房产类型")}<select name="propertyType" defaultValue="APARTMENT_BUILDING">{propertyTypes.map(([value,label]) => <option value={value} key={value}>{label}</option>)}</select></label>
            <label className="wide">{t("Street address","街道地址")}<input name="streetAddress" required placeholder="1234 W 8th Avenue" /></label>
            <label>{t("City","城市")}<input name="city" required defaultValue="Vancouver" /></label>
            <label>{t("Province","省份")}<select name="provinceCode" defaultValue="BC">{provinces.map((province) => <option key={province}>{province}</option>)}</select></label>
            <label>{t("Postal code","邮政编码")}<input name="postalCode" required placeholder="V6H 1C4" /></label>
            <label className="full">{t("Description","说明")}<textarea name="propertyDescription" rows={2} /></label>
          </div></fieldset>}
          <fieldset><legend>{t("Rental unit","出租 Unit")}</legend><div className="form-grid">
            <label>{t("Unit number","Unit 编号")}<input name="unitNumber" required defaultValue={mode === "edit" ? rental?.unitNumber : ""} placeholder={mode === "create" ? t("Main","主单元") : t("e.g. 203","例如：203")} /></label>
            <label>{t("Monthly rent (CAD)","月租（CAD）")}<input name="askingMonthlyRent" type="number" min="0" step="0.01" required defaultValue={mode === "edit" ? rental?.askingMonthlyRent : ""} /></label>
            <label>{t("Deposit (CAD)","押金（CAD）")}<input name="defaultDeposit" type="number" min="0" step="0.01" defaultValue={mode === "edit" ? rental?.defaultDeposit : 0} /></label>
            <label>{t("Bedrooms","卧室")}<input name="bedrooms" type="number" min="0" step="0.5" required defaultValue={mode === "edit" ? rental?.bedrooms : 1} /></label>
            <label>{t("Bathrooms","卫生间")}<input name="bathrooms" type="number" min="0" step="0.5" required defaultValue={mode === "edit" ? rental?.bathrooms : 1} /></label>
            <label>{t("Area (sq ft)","面积（平方英尺）")}<input name="areaSqFt" type="number" min="1" defaultValue={mode === "edit" ? rental?.areaSqFt || "" : ""} /></label>
            <label>{t("Parking spaces","停车位")}<input name="parkingSpaces" type="number" min="0" defaultValue={mode === "edit" ? rental?.parkingSpaces : 0} /></label>
            <label>{t("Available from","可入住日期")}<input name="availableFrom" type="date" defaultValue={mode === "edit" ? rental?.availableFrom?.slice(0,10) || "" : ""} /></label>
            <label>{t("Furnishing","家具情况")}<select name="furnishingStatus" defaultValue={mode === "edit" ? rental?.furnishingStatus : "UNFURNISHED"}><option value="UNFURNISHED">{t("Unfurnished","无家具")}</option><option value="PARTIALLY_FURNISHED">{t("Partially furnished","部分家具")}</option><option value="FURNISHED">{t("Furnished","带家具")}</option></select></label>
            <label>{t("Pet policy","宠物政策")}<select name="petPolicy" defaultValue={mode === "edit" ? rental?.petPolicy : "NOT_ALLOWED"}><option value="ALLOWED">{t("Allowed","允许")}</option><option value="CONDITIONAL">{t("Conditional","有条件允许")}</option><option value="NOT_ALLOWED">{t("Not allowed","不允许")}</option></select></label>
            <label>{t("Status override","状态覆盖")}<select name="statusOverride" defaultValue={mode === "edit" && rental && ["MAINTENANCE","PAUSED"].includes(rental.effectiveStatus) ? rental.effectiveStatus : ""}><option value="">{t("Automatic","自动")}</option><option value="MAINTENANCE">{t("Maintenance","维修中")}</option><option value="PAUSED">{t("Paused","暂停出租")}</option></select></label>
            <label className="wide">{t("Override reason","覆盖原因")}<input name="statusOverrideReason" placeholder={t("Optional internal reason","可选的内部原因")} /></label>
          </div></fieldset>
          <fieldset><legend>{t("Agent assignment","经纪人分配")}</legend><div className="agent-picker"><select value={selectedAgent} onChange={(e) => setSelectedAgent(e.target.value)}><option value="">{t("Unassigned","未分配")}</option>{agents.map((agent) => <option value={agent.id} key={agent.id}>{agent.name}</option>)}</select><button type="button" className="secondary-button" onClick={() => setShowAgentForm((value) => !value)}>＋ {t("New agent","新建经纪人")}</button></div></fieldset>
          {error && <p className="form-error modal-error" role="alert">{error}</p>}
        </div>
        <footer>{mode === "edit" && <><button type="button" className="archive-button" onClick={archive} disabled={saving}>{t("Archive unit","归档 Unit")}</button><button type="button" className="secondary-button" onClick={editProperty}>{t("Edit property address","编辑房产地址")}</button><button type="button" className="secondary-button" onClick={() => onAddUnit(rental!)}>＋ {t("Add unit","添加 Unit")}</button></>}<span /><button type="button" className="secondary-button" onClick={onClose}>{t("Cancel","取消")}</button><button className="primary-button" disabled={saving}>{saving ? t("Saving…","保存中…") : t("Save","保存")}</button></footer>
      </form>
      {showAgentForm && <div className="nested-modal"><form onSubmit={createAgent}><h3>Add an agent</h3><div className="form-grid"><label>First name<input name="firstName" required /></label><label>Last name<input name="lastName" required /></label><label>Email<input name="agentEmail" type="email" /></label><label>Phone<input name="agentPhone" /></label></div><div className="nested-actions"><button type="button" className="secondary-button" onClick={() => setShowAgentForm(false)}>Cancel</button><button className="primary-button">Add agent</button></div></form></div>}
    </section>
  </div>;
}
