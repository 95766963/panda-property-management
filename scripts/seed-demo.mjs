import "dotenv/config";
import process from "node:process";
import pg from "pg";
import { faker } from "@faker-js/faker";

if(process.env.NODE_ENV==="production")throw new Error("Demo data is disabled in production.");
if(process.env.ALLOW_DEMO_SEED!=="true")throw new Error("Set ALLOW_DEMO_SEED=true in .env to confirm demo data generation.");
if(!process.env.DATABASE_URL)throw new Error("DATABASE_URL is required.");

faker.seed(20260818);
const client=new pg.Client({connectionString:process.env.DATABASE_URL});
const iso=date=>date.toISOString().slice(0,10);
const addDays=(date,days)=>new Date(date.getTime()+days*86400000);
const postal=()=>`${faker.helpers.arrayElement("VABCEGHJKLMNPRSTXY")}${faker.number.int({min:0,max:9})}${faker.helpers.arrayElement("ABCEGHJKLMNPRSTVWXYZ")} ${faker.number.int({min:0,max:9})}${faker.helpers.arrayElement("ABCEGHJKLMNPRSTVWXYZ")}${faker.number.int({min:0,max:9})}`;
const cities=[["Vancouver",49.2827,-123.1207],["Burnaby",49.2488,-122.9805],["Richmond",49.1666,-123.1336],["Surrey",49.1913,-122.8490],["Coquitlam",49.2838,-122.7932],["New Westminster",49.2057,-122.9110]];

await client.connect();
try{
  await client.query("BEGIN");
  const admin=(await client.query(`SELECT id FROM users WHERE role='ADMIN' AND archived_at IS NULL ORDER BY created_at LIMIT 1`)).rows[0];
  if(!admin)throw new Error("Create an Admin account before generating demo data.");

  await client.query(`DELETE FROM maintenance_documents WHERE work_order_id IN(SELECT id FROM maintenance_work_orders WHERE is_demo)`);
  await client.query(`DELETE FROM maintenance_work_orders WHERE is_demo`);
  await client.query(`DELETE FROM lease_tenants WHERE lease_id IN(SELECT id FROM leases WHERE is_demo)`);
  await client.query(`DELETE FROM leases WHERE is_demo`);
  await client.query(`DELETE FROM unit_agent_assignments WHERE unit_id IN(SELECT id FROM units WHERE is_demo)`);
  await client.query(`DELETE FROM tenants WHERE is_demo`);
  await client.query(`DELETE FROM units WHERE is_demo`);
  await client.query(`DELETE FROM properties WHERE is_demo`);
  await client.query(`DELETE FROM agents WHERE is_demo`);

  const agents=[];
  for(let i=0;i<12;i++){const first=faker.person.firstName(),last=faker.person.lastName();const row=(await client.query(`INSERT INTO agents(first_name,last_name,email,phone,licence_number,notes,is_demo)VALUES($1,$2,$3,$4,$5,$6,true)RETURNING id`,[first,last,`${first}.${last}.${i}@example.test`.toLowerCase().replaceAll(" ",""),faker.phone.number(),`DEMO-BC-${String(i+1).padStart(4,"0")}`,"Fictional demo agent"])).rows[0];agents.push(row.id);}

  const tenants=[];
  for(let i=0;i<300;i++){const first=faker.person.firstName(),last=faker.person.lastName();const row=(await client.query(`INSERT INTO tenants(first_name,last_name,email,phone,emergency_contact_name,emergency_contact_phone,notes,is_demo)VALUES($1,$2,$3,$4,$5,$6,$7,true)RETURNING id`,[first,last,`${first}.${last}.${i}@example.test`.toLowerCase().replaceAll(" ",""),faker.phone.number(),faker.person.fullName(),faker.phone.number(),"Fictional demo tenant"])).rows[0];tenants.push(row.id);}

  const units=[];
  for(let p=0;p<80;p++){
    const [city,lat,lng]=cities[p%cities.length],street=`${100+p*7} ${faker.location.street()}`;
    const property=(await client.query(`INSERT INTO properties(name,property_type,street_address,city,province_code,postal_code,latitude,longitude,geocoding_status,geocoded_at,description,is_demo)VALUES($1,$2,$3,$4,'BC',$5,$6,$7,'SUCCESS',now(),$8,true)RETURNING id`,[`${faker.word.adjective()} ${faker.helpers.arrayElement(["Court","Residences","Gardens","Place"])}`,faker.helpers.arrayElement(["APARTMENT_BUILDING","CONDO","TOWNHOUSE","MULTIPLEX"]),street,city,postal(),lat+faker.number.float({min:-.025,max:.025}),lng+faker.number.float({min:-.025,max:.025}),"Fully fictional demonstration property"])).rows[0];
    const count=p<10?4:3;
    for(let u=0;u<count;u++){const status=p%13===0&&u===0?"MAINTENANCE":p%17===0&&u===1?"PAUSED":null;const rent=faker.number.int({min:1750,max:4200});const unit=(await client.query(`INSERT INTO units(property_id,unit_number,bedrooms,bathrooms,area_sq_ft,parking_spaces,furnishing_status,pet_policy,asking_monthly_rent,default_deposit,available_from,status_override,status_override_reason,is_demo)VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true)RETURNING id`,[property.id,String(101+u),faker.number.int({min:0,max:4}),faker.helpers.arrayElement([1,1,1.5,2,2.5]),faker.number.int({min:450,max:1800}),faker.number.int({min:0,max:2}),faker.helpers.arrayElement(["UNFURNISHED","PARTIALLY_FURNISHED","FURNISHED"]),faker.helpers.arrayElement(["ALLOWED","CONDITIONAL","NOT_ALLOWED"]),rent,Math.round(rent/2),iso(addDays(new Date(),faker.number.int({min:-30,max:90}))),status,status?"Fictional demo status":null])).rows[0];units.push(unit.id);await client.query(`INSERT INTO unit_agent_assignments(unit_id,agent_id,created_by)VALUES($1,$2,$3)`,[unit.id,agents[(p+u)%agents.length],admin.id]);}
  }

  let leaseCount=0;
  for(let i=0;i<units.length;i++){
    if(i<175){const start=addDays(new Date(),-faker.number.int({min:20,max:320})),end=addDays(start,365);const lease=(await client.query(`INSERT INTO leases(unit_id,status,signed_at,starts_on,ends_on,actual_move_in_on,monthly_rent,deposit_amount,is_demo)VALUES($1,'ACTIVE',$2,$3,$4,$3,$5,$6,true)RETURNING id`,[units[i],start,iso(start),iso(end),faker.number.int({min:1750,max:4200}),faker.number.int({min:800,max:2000})])).rows[0];await client.query(`INSERT INTO lease_tenants(lease_id,tenant_id,is_primary,joined_on)VALUES($1,$2,true,$3)`,[lease.id,tenants[i%tenants.length],iso(start)]);if(i%4===0)await client.query(`INSERT INTO lease_tenants(lease_id,tenant_id,is_primary,joined_on)VALUES($1,$2,false,$3)`,[lease.id,tenants[(i+177)%tenants.length],iso(start)]);leaseCount++;}
    if(i<200){const end=addDays(new Date(),-faker.number.int({min:45,max:400})),start=addDays(end,-365);const lease=(await client.query(`INSERT INTO leases(unit_id,status,starts_on,ends_on,actual_move_in_on,actual_move_out_on,monthly_rent,deposit_amount,is_demo)VALUES($1,'EXPIRED',$2,$3,$2,$3,$4,$5,true)RETURNING id`,[units[i],iso(start),iso(end),faker.number.int({min:1500,max:3500}),faker.number.int({min:750,max:1700})])).rows[0];await client.query(`INSERT INTO lease_tenants(lease_id,tenant_id,is_primary,joined_on,left_on)VALUES($1,$2,true,$3,$4)`,[lease.id,tenants[(i+73)%tenants.length],iso(start),iso(end)]);leaseCount++;}
  }

  for(let i=0;i<70;i++){const unitId=units[(i*3)%units.length];const property=(await client.query(`SELECT property_id FROM units WHERE id=$1`,[unitId])).rows[0];const status=faker.helpers.arrayElement(["NEW","ASSIGNED","IN_PROGRESS","WAITING_PARTS","COMPLETED"]);const actual=status==="COMPLETED"?faker.number.int({min:80,max:1800}):null;await client.query(`INSERT INTO maintenance_work_orders(property_id,unit_id,assigned_agent_id,title,description,priority,status,scheduled_for,completed_at,estimated_cost,actual_cost,internal_notes,created_by,is_demo)VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true)`,[property.property_id,unitId,agents[i%agents.length],faker.helpers.arrayElement(["Leaking faucet","Heating inspection","Appliance repair","Paint touch-up","Window seal repair","Smoke alarm service"]),"Fictional demonstration work order",faker.helpers.arrayElement(["LOW","NORMAL","HIGH","URGENT"]),status,addDays(new Date(),faker.number.int({min:-15,max:30})),status==="COMPLETED"?new Date():null,faker.number.int({min:100,max:2000}),actual,"No payment processing",admin.id]);}
  await client.query("COMMIT");
  console.log(`Demo data generated: 80 properties, ${units.length} units, 12 agents, 300 tenants, ${leaseCount} leases, 70 work orders.`);
}catch(error){await client.query("ROLLBACK");throw error;}finally{await client.end();}
