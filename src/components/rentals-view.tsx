"use client";

import dynamic from "next/dynamic";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type { AgentOption, MapBounds, RentalStatus, RentalUnit } from "@/types/rentals";
import { PropertyManagerModal } from "@/components/property-manager-modal";
import { UnitDetailsModal } from "@/components/unit-details-modal";
import { useText } from "@/components/locale-context";

const RentalMap = dynamic(() => import("@/components/rental-map").then((m) => m.RentalMap), { ssr: false });
const statusLabels: Record<RentalStatus, [string,string]> = { VACANT: ["Vacant","空置"], OCCUPIED: ["Occupied","已出租"], EXPIRING_SOON: ["Expiring soon","即将到期"], PRE_LEASED: ["Pre-leased","已预租"], MAINTENANCE: ["Maintenance","维修中"], PAUSED: ["Paused","暂停出租"] };

function normalize(row: Record<string, unknown>): RentalUnit {
  return {
    unitId: String(row.unit_id), propertyId: String(row.property_id), propertyName: String(row.property_name), propertyType: String(row.property_type),
    streetAddress: String(row.street_address), city: String(row.city), provinceCode: String(row.province_code), postalCode: String(row.postal_code),
    latitude: row.latitude == null ? null : Number(row.latitude), longitude: row.longitude == null ? null : Number(row.longitude), unitNumber: String(row.unit_number),
    bedrooms: Number(row.bedrooms), bathrooms: Number(row.bathrooms), areaSqFt: row.area_sq_ft == null ? null : Number(row.area_sq_ft), parkingSpaces: Number(row.parking_spaces),
    furnishingStatus: String(row.furnishing_status), petPolicy: String(row.pet_policy), askingMonthlyRent: Number(row.asking_monthly_rent), defaultDeposit: Number(row.default_deposit), currency: String(row.currency),
    availableFrom: row.available_from ? String(row.available_from) : null, effectiveStatus: String(row.effective_status) as RentalStatus,
    agentId: row.agent_id ? String(row.agent_id) : null, agentName: row.agent_name ? String(row.agent_name) : null,
  };
}

export function RentalsView() {
  const { zh, text: t } = useText();
  const [rentals, setRentals] = useState<RentalUnit[]>([]);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<"split" | "list">("split");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [bounds, setBounds] = useState<MapBounds | null>(null);
  const [manager, setManager] = useState<{ mode: "create" | "edit" | "add-unit"; rental?: RentalUnit } | null>(null);
  const [details, setDetails] = useState<RentalUnit | null>(null);

  const load = useCallback(async (nextFilters = filters, nextBounds = bounds) => {
    setLoading(true); setError("");
    const params = new URLSearchParams(Object.entries(nextFilters).filter(([, value]) => value));
    if (query) params.set("keyword", query);
    if (nextBounds) Object.entries(nextBounds).forEach(([key, value]) => params.set(key, String(value)));
    const response = await fetch(`/api/rentals?${params}`);
    if (!response.ok) { setError(t("Could not load rentals. Check the database connection.","无法加载租赁房源，请检查数据库连接。")); setLoading(false); return; }
    const body = await response.json();
    setRentals(body.rentals.map(normalize)); setLoading(false);
  }, [bounds, filters, query, t]);

  useEffect(() => { fetch("/api/agents").then((r) => r.ok ? r.json() : { agents: [] }).then((b) => setAgents(b.agents)); }, []);
  useEffect(() => {
    fetch("/api/rentals")
      .then(async (response) => {
        if (!response.ok) throw new Error("Rental request failed");
        return response.json();
      })
      .then((body) => setRentals(body.rentals.map(normalize)))
      .catch(() => setError(t("Could not load rentals. Check the database connection.","无法加载租赁房源，请检查数据库连接。")))
      .finally(() => setLoading(false));
  }, [t]);

  function submit(event: FormEvent) { event.preventDefault(); void load(filters, bounds); }
  function setFilter(name: string, value: string) { setFilters((current) => ({ ...current, [name]: value })); }
  const summary = useMemo(() => rentals.reduce((counts, rental) => ({ ...counts, [rental.effectiveStatus]: (counts[rental.effectiveStatus] || 0) + 1 }), {} as Record<string, number>), [rentals]);

  function saved() { setManager(null); void load(filters, bounds); }

  return <>
    <header className="topbar"><div><p className="eyebrow">{t("PORTFOLIO","房源组合")}</p><h1>{t("Rental properties","租赁房源")}</h1></div><div className="top-actions"><button className="icon-button" title={t("Notifications","通知")}>◦</button><button className="primary-button" onClick={() => setManager({ mode: "create" })}>＋ {t("Add property","添加房产")}</button></div></header>
    <section className="stat-row">
      <div><span>{t("Visible units","显示 Unit")}</span><strong>{rentals.length}</strong></div><div><span>{t("Vacant","空置")}</span><strong>{summary.VACANT || 0}</strong></div><div><span>{t("Occupied","已出租")}</span><strong>{summary.OCCUPIED || 0}</strong></div><div><span>{t("Needs attention","需要关注")}</span><strong>{(summary.EXPIRING_SOON || 0) + (summary.MAINTENANCE || 0)}</strong></div>
    </section>
    <form className="filters" onSubmit={submit}>
      <div className="search-box"><span>⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search address, property or unit","搜索地址、房产或 Unit")} /></div>
      <input inputMode="numeric" placeholder={t("Min rent","最低租金")} onChange={(e) => setFilter("minRent", e.target.value)} />
      <input inputMode="numeric" placeholder={t("Max rent","最高租金")} onChange={(e) => setFilter("maxRent", e.target.value)} />
      <select onChange={(e) => setFilter("agentId", e.target.value)}><option value="">{t("All agents","所有经纪人")}</option>{agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select>
      <select onChange={(e) => setFilter("statuses", e.target.value)}><option value="">{t("All statuses","所有状态")}</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label[zh?1:0]}</option>)}</select>
      <button className="filter-button">{t("Apply","筛选")}</button>
      <div className="view-toggle"><button type="button" className={view === "split" ? "active" : ""} onClick={() => setView("split")}>{t("Map","地图")}</button><button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")}>{t("List","列表")}</button></div>
    </form>
    {error && <div className="error-banner">{error}</div>}
    <section className={`content-grid ${view === "list" ? "list-only" : ""}`}>
      <div className="rental-list">
        <div className="list-heading"><strong>{loading ? t("Loading…","加载中…") : `${rentals.length} ${t("units","个 Unit")}`}</strong><select onChange={(e) => { const next = { ...filters, sort: e.target.value }; setFilters(next); void load(next, bounds); }}><option value="updated">{t("Recently updated","最近更新")}</option><option value="rent_asc">{t("Rent: low to high","租金：从低到高")}</option><option value="rent_desc">{t("Rent: high to low","租金：从高到低")}</option><option value="available">{t("Available first","可入住优先")}</option></select></div>
        {!loading && rentals.length === 0 && !error && <div className="empty-state"><strong>{t("No rentals found","没有找到房源")}</strong><span>{t("Try widening the filters or map area.","请扩大筛选条件或地图范围。")}</span></div>}
        {rentals.map((rental) => <article className="rental-card" key={rental.unitId}>
          <div className="property-image"><span>{rental.propertyName.slice(0, 1)}</span></div>
          <div className="card-body"><div className="card-title"><div><h2>{rental.propertyName}</h2><p>{rental.streetAddress}, {t("Unit","单元")} {rental.unitNumber}</p></div><div className="card-controls"><span className={`status ${rental.effectiveStatus.toLowerCase()}`}>{statusLabels[rental.effectiveStatus][zh?1:0]}</span><button className="records-button" onClick={() => setDetails(rental)} aria-label={t(`Manage records for Unit ${rental.unitNumber}`,`管理 Unit ${rental.unitNumber} 的记录`)}>{t("Files","档案")}</button><button onClick={() => setManager({ mode: "edit", rental })} aria-label={t(`Edit Unit ${rental.unitNumber}`,`编辑 Unit ${rental.unitNumber}`)}>•••</button></div></div>
          <div className="features"><span>{rental.bedrooms} bd</span><span>{rental.bathrooms} ba</span>{rental.areaSqFt && <span>{rental.areaSqFt.toLocaleString()} ft²</span>}</div>
          <div className="card-footer"><div><small>{t("Agent","经纪人")}</small><strong>{rental.agentName || t("Unassigned","未分配")}</strong></div><div className="rent"><strong>CAD {rental.askingMonthlyRent.toLocaleString()}</strong><span>{t("/ month","/ 月")}</span></div></div></div>
        </article>)}
      </div>
      {view === "split" && <RentalMap rentals={rentals} onSearchArea={(next) => { setBounds(next); void load(filters, next); }} />}
    </section>
    {manager && <PropertyManagerModal mode={manager.mode} rental={manager.rental} agents={agents} onClose={() => setManager(null)} onSaved={saved} onAddUnit={(rental) => setManager({ mode: "add-unit", rental })} onAgentCreated={(agent) => setAgents((current) => [...current, agent].sort((a,b) => a.name.localeCompare(b.name)))} />}
    {details && <UnitDetailsModal rental={details} onClose={() => setDetails(null)} onChanged={() => void load(filters, bounds)} />}
  </>;
}
